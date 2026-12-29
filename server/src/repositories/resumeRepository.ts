import { supabase } from "../services/supabase/client";

export const findOwnedResume = async (resumeId: string, userId: string) =>
  supabase.from("resumes").select("*").eq("id", resumeId).eq("user_id", userId).single();

export const listOwnedResumes = async (userId: string) =>
  supabase.from("resumes").select("*").eq("user_id", userId).order("created_at", { ascending: false });

export const insertOwnedResume = async (
  userId: string,
  input: {
    file_url: string;
    file_name: string;
    extracted_skills: string[];
    extracted_experience: Record<string, unknown>;
    generated_question_ids: string[];
  }
) =>
  supabase
    .from("resumes")
    .insert({ user_id: userId, ...input })
    .select("*")
    .single();

export const deleteOwnedResume = async (resumeId: string, userId: string) =>
  supabase.from("resumes").delete().eq("id", resumeId).eq("user_id", userId).select("*").single();
