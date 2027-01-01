-- Requires migrations 021 and 026. Only the backend can create or settle checkouts.
begin;
create table public.billing_checkouts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid references public.profiles(id) on delete set null,
 gateway text not null check (gateway in ('stripe','razorpay')),
 term text not null check (term in ('once','monthly','annual')),
 amount integer not null check (amount > 0),
 remote_id text unique, checkout_url text, paid_at timestamptz, ended boolean not null default false,
 expires_at timestamptz not null default now()+interval '36 minutes'
);
create index on public.billing_checkouts(user_id,expires_at);
alter table public.billing_checkouts enable row level security;
revoke all on public.billing_checkouts from anon,authenticated;
grant all on public.billing_checkouts to service_role;
alter table public.profiles add column paid_until timestamptz,
 add column razorpay_subscription_id text unique, add column last_payment_ref text;
create function public.protect_billing_fields() returns trigger language plpgsql as $$
begin
 if current_user in ('anon','authenticated') and
 (new.paid_until,new.razorpay_subscription_id,new.last_payment_ref) is distinct from
 (old.paid_until,old.razorpay_subscription_id,old.last_payment_ref) then
 raise exception 'Protected billing fields';
 end if;
 return new;
end $$;
create trigger protect_billing_fields before insert or update on public.profiles
 for each row execute function public.protect_billing_fields();

create function public.reserve_checkout(uid uuid, provider text, billing_term text, price integer)
returns jsonb language plpgsql set search_path=public as $$
declare p profiles; c billing_checkouts;
begin
 select * into strict p from profiles where id=uid for update;
 if p.deletion_requested_at is not null or p.stripe_subscription_id is not null or
 p.razorpay_subscription_id is not null or p.plan='enterprise' or
 (p.plan='pro' and (p.paid_until is null or p.paid_until>now())) then
 return jsonb_build_object('blocked',true);
 end if;
 select * into c from billing_checkouts where user_id=uid and paid_at is null and expires_at>now()
 order by expires_at desc limit 1;
 if found then
 if c.gateway=provider and c.term=billing_term and c.checkout_url is not null then
 return jsonb_build_object('url',c.checkout_url);
 end if;
 return jsonb_build_object('pending',true);
 end if;
 insert into billing_checkouts(user_id,gateway,term,amount) values(uid,provider,billing_term,price) returning * into c;
 return jsonb_build_object('id',c.id);
end $$;

-- A receipt and its access grant commit together. Replays never extend access.
create function public.capture_checkout(provider text, remote text, payment text, price integer,
 paid_time timestamptz, period_end timestamptz)
returns uuid language plpgsql set search_path=public as $$
declare c billing_checkouts; p profiles; ref text:=provider||':'||payment; until_date timestamptz;
begin
 select * into strict c from billing_checkouts where remote_id=remote and gateway=provider for update;
 if c.user_id is null then return null; end if;
 select * into strict p from profiles where id=c.user_id for update;
 if exists(select 1 from stripe_transactions_mirror where stripe_event_id=ref) then return c.user_id; end if;
 if c.term='once' and c.paid_at is not null then raise exception 'Already paid'; end if;
 if price is distinct from c.amount or payment is null or paid_time is null or
 ((c.term='once') is distinct from (period_end is null)) then raise exception 'Payment mismatch'; end if;
 until_date:=coalesce(period_end,paid_time+interval '30 days');
 if p.stripe_subscription_id is not null or p.deletion_requested_at is not null or
 (p.razorpay_subscription_id is not null and p.razorpay_subscription_id<>remote) then
 raise exception 'Billing conflict'; end if;
 insert into stripe_transactions_mirror(stripe_event_id,stripe_object_id,user_id,event_type,amount_minor,status,occurred_at)
 values(ref,payment,c.user_id,provider||'.'||c.term,price,'paid',paid_time);
 update billing_checkouts set paid_at=paid_time,checkout_url=null where id=c.id;
 if p.plan<>'enterprise' and until_date>now() and (p.paid_until is null or until_date>p.paid_until) then
 update profiles set paid_until=until_date,plan='pro',billing_past_due=false,last_payment_ref=ref,
 razorpay_subscription_id=case when c.term<>'once' and not c.ended then remote end where id=c.user_id;
 end if;
 return c.user_id;
end $$;
revoke execute on function public.reserve_checkout(uuid,text,text,integer),public.capture_checkout(text,text,text,integer,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.reserve_checkout(uuid,text,text,integer),public.capture_checkout(text,text,text,integer,timestamptz,timestamptz) to service_role;
commit;
