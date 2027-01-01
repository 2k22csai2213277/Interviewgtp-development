-- Retire only exact title/body matches. Keep IDs for interview history.
with starter(title, body) as (values
  ('Two Sum', 'Given an array of integers and a target, return indices of two numbers that add up to the target.'),
  ('Reverse Linked List', 'Reverse a singly linked list iteratively and explain the pointer updates.'),
  ('Binary Search', 'Explain binary search and common boundary pitfalls when searching a sorted array.'),
  ('LRU Cache', 'Design an LRU cache with get and put in O(1) time.'),
  ('Merge Intervals', 'Given intervals, merge all overlapping intervals and return the condensed set.'),
  ('Design URL Shortener', 'Design a service like bit.ly that creates short URLs and redirects users efficiently.'),
  ('Design Uber', 'Design a ride-hailing system with rider matching, location updates, and trip lifecycle.'),
  ('Design WhatsApp', 'Design a messaging platform supporting one-to-one chat, groups, delivery receipts, and media.'),
  ('Rate Limiter', 'Design a distributed rate limiter for an API gateway.'),
  ('CDN', 'Explain how a CDN works and what design choices matter for static and dynamic content.'),
  ('Tell Me About A Challenge', 'Tell me about a difficult technical or personal challenge and how you handled it.'),
  ('Conflict With Teammate', 'Describe a time you had a conflict with a teammate and how you resolved it.'),
  ('Greatest Achievement', 'What is your greatest achievement so far?'),
  ('Leadership Example', 'Tell me about a time you showed leadership without formal authority.'),
  ('Biggest Failure', 'Tell me about your biggest failure and what you learned from it.'),
  ('Why This Company', 'Why do you want to work at this company?'),
  ('Five Year Plan', 'Where do you see yourself in five years?'),
  ('Salary Expectations', 'What are your salary expectations?'),
  ('Why Should We Hire You', 'Why should we hire you?'),
  ('Greatest Strength And Weakness', 'What is your greatest strength and weakness?'),
  ('Virtual DOM', 'What is the Virtual DOM and how does it help React render UI?'),
  ('CSS Specificity', 'Explain CSS specificity and how conflicts are resolved.'),
  ('Event Loop', 'Explain the JavaScript event loop, including microtasks and macrotasks.'),
  ('React Hooks Rules', 'What are the rules of React hooks and why do they exist?'),
  ('Web Vitals', 'What are Core Web Vitals and how would you improve them?'),
  ('ACID Properties', 'Explain ACID properties in database transactions.'),
  ('Index Types', 'Explain common database index types and when to use them.'),
  ('N+1 Problem', 'What is the N+1 query problem and how do you fix it?'),
  ('Normalization', 'Explain database normalization and when denormalization is useful.'),
  ('CAP Theorem', 'Explain the CAP theorem and how it affects distributed database design.')
)
update public.questions q set is_published = false, workflow_status = 'archived'
from starter s where q.title = s.title and q.body = s.body and q.owner_user_id is null
  and q.updated_by is null and q.is_published
  and not exists (select 1 from unnest(q.tags) as tag where tag like 'edition-%');

insert into public.categories (name, slug, icon, color, type, display_order) values
  ('DSA', 'dsa', 'binary', '#6366F1', 'technical', 1),
  ('System Design', 'system-design', 'network', '#10B981', 'technical', 2),
  ('Behavioral', 'behavioral', 'messages-square', '#F59E0B', 'behavioral', 3),
  ('HR', 'hr', 'briefcase', '#EF4444', 'hr', 4),
  ('Frontend', 'frontend', 'monitor', '#8B5CF6', 'technical', 5),
  ('Database', 'database', 'database', '#06B6D4', 'technical', 6)
on conflict (slug) do nothing;

with rubric as (
  select '{
    "criteria": [
      { "name": "correctness", "description": "Technical accuracy and completeness", "max_points": 40 },
      { "name": "depth", "description": "Depth of reasoning and trade-off awareness", "max_points": 25 },
      { "name": "examples", "description": "Specific examples, edge cases, or scenarios", "max_points": 20 },
      { "name": "clarity", "description": "Structured, concise communication", "max_points": 15 }
    ],
    "total_points": 100
  }'::jsonb as value
),
problems(id, topic, level, title, body, hint, answer) as (values
  ('dcee68c9-63b4-46f5-b901-b6603d6d3a38', 'arrays', 'easy', 'First Record Drop', 'Description
Input is an array a of n signed integers. Indices start at zero. Return the first index whose value is strictly below every earlier value. Ignore index zero and return -1 if none qualifies.

Example 1
Input: [4,4,6,2]
Output: 3

Example 2
Input: [1,1]
Output: -1

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'What value must a new low beat?', 'Scan after the first element and return the first value index below a[0]. O(n) time, O(1) space.'),
  ('060b0aec-eab4-416d-a168-78462cdafaac', 'arrays', 'easy', 'Stable Cargo Shift', 'Description
Input is an array a of n signed integers. Indices start at zero. Move all zeros to the beginning in place while preserving the order of nonzero loads. Return the resulting array.

Example 1
Input: [2,0,-1,0]
Output: [0,0,2,-1]

Example 2
Input: [3]
Output: [3]

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'Which end can safely receive a load?', 'Write nonzeros from right to left, then fill the unused prefix with zeros. Linear time and constant space.'),
  ('e0d9417b-ec88-4cd1-afa1-5f3ccc722064', 'arrays', 'easy', 'Nearest Balance Gate', 'Description
Input is an array a of n signed integers. Indices start at zero. At a gate i, exclude a[i] and compare the sums on its two sides. Return the smallest i minimizing their absolute difference. Empty sides sum to zero.

Example 1
Input: [3,7,2]
Output: 1

Example 2
Input: [5,5]
Output: 0

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'Compute the total before moving the gate.', 'Maintain left sum L and calculate right as total-L-a[i]. Update the result only on strict improvement.'),
  ('5f4b97df-628d-4b39-b08d-84173431daf4', 'arrays', 'easy', 'Second Distinct Peak', 'Description
Input is an array a of n signed integers. Indices start at zero. Return the second largest distinct reading, or null if all readings agree. Avoid sorting.

Example 1
Input: [5,5,1,3]
Output: 3

Example 2
Input: [-4,-4]
Output: null

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'A tie cannot take second place.', 'Keep two distinct maxima, shifting the former first down on a new record. Use missing sentinels for negative inputs.'),
  ('726a304d-aa2e-4abd-ba6a-892dde0ce280', 'arrays', 'easy', 'Sorted Seam', 'Description
Input is an array a of n signed integers. Indices start at zero. Return the length of the longest contiguous nondecreasing run. Equal adjacent readings continue the run.

Example 1
Input: [1,2,2,0,4]
Output: 3

Example 2
Input: [3,2,1]
Output: 1

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'When must a new run begin?', 'Reset the running length to one on each strict descent and track its maximum in one pass.'),
  ('796b029b-b377-4640-a5e9-21a65691b35f', 'arrays', 'medium', 'Cold Storage Span', 'Description
Input is an array a of n signed integers. Indices start at zero. Find the longest nonempty contiguous block whose sum is zero. Return its length, or zero if no such block exists.

Example 1
Input: [2,-2,4,-4,5]
Output: 4

Example 2
Input: [1,2]
Output: 0

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'Equal running totals cancel.', 'Map each prefix total to its first index, seeding zero at -1. Maximize distance on repeats in expected O(n).'),
  ('781a2100-7909-474e-a2ac-f2a76a6dde90', 'arrays', 'medium', 'Shipment Multiples', 'Description
Input is an array a of n signed integers. Indices start at zero. Count contiguous nonempty blocks whose total is divisible by seven. Include blocks with negative and zero totals.

Example 1
Input: [7,2,5]
Output: 3

Example 2
Input: [0,0]
Output: 3

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'Compare remainders of prefix totals.', 'Seed remainder zero once, normalize signed residues modulo seven and add each prior frequency before incrementing it. Use a wide count.'),
  ('4ee25914-c96c-4ffb-85f4-9102e7610967', 'arrays', 'medium', 'Circular Battery Burst', 'Description
Input is an array a of n signed integers. Indices start at zero. Return the maximum sum of a nonempty contiguous run around a ring. Visit each index at most once.

Example 1
Input: [8,-6,5]
Output: 13

Example 2
Input: [-3,-1]
Output: -1

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'A wrapped run omits one linear block.', 'Track maximum and minimum subarray sums and total. Compare best linear with total minus minimum, avoiding an empty selection for all-negative input.'),
  ('02da0bd9-f912-4c79-8b60-1d1d3b235866', 'arrays', 'medium', 'First Missing Crate', 'Description
Input is an array a of n signed integers. Indices start at zero. Return the smallest positive integer missing from a. You may rearrange a but use only constant extra storage and linear time.

Example 1
Input: [3,4,-1,1]
Output: 2

Example 2
Input: [1,2,2]
Output: 3

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'Which index belongs to crate x?', 'Swap each in-range x to x-1 until placed or duplicated. The first mismatch gives index+1, otherwise n+1. Each swap fixes a position.'),
  ('d6962ebf-618b-4026-a993-6dd1a0a9a7e6', 'arrays', 'hard', 'Cooling Tower Contribution', 'Description
Input is an array a of n signed integers. Indices start at zero. Sum the minimum reading of every nonempty contiguous block. Return the exact integer, counting overlapping blocks separately.

Example 1
Input: [3,1,2]
Output: 9

Example 2
Input: [2,2]
Output: 6

Constraints
1 <= n <= 100000
-1000000 <= a[i] <= 1000000', 'Break ties consistently between equal minima.', 'Use monotonic stacks for previous strictly smaller and next smaller-or-equal positions. Multiply each value by both boundary distances and sum in 64 bits.'),
  ('56a9312f-4326-4623-b0c6-68800e7ed7a0', 'strings', 'easy', 'Unique Beacon', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Return the first position of a letter appearing exactly once, or -1 when none exists.

Example 1
Input: "aabcbd"
Output: 3

Example 2
Input: ""
Output: -1

Constraints
0 <= length(s) <= 100000', 'Order matters after counting.', 'Count occurrences, then scan in original order for frequency one. O(n) time and fixed alphabet space.'),
  ('51d11740-bd8e-4eeb-a0a0-6d7d91fd51cb', 'strings', 'easy', 'Consecutive Label Encoder', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Replace each maximal run by its letter followed by the decimal run length, including runs of length one.

Example 1
Input: "aaabbc"
Output: "a3b2c1"

Example 2
Input: ""
Output: ""

Constraints
0 <= length(s) <= 100000', 'Flush the last group as well.', 'Walk each run to its end, append the letter and length to a buffer, then join once.'),
  ('2e0aafb9-3d2f-478e-b33a-1bb19172d3ec', 'strings', 'easy', 'Mirror Repair Cost', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Return the fewest single-letter substitutions needed to make s read the same forwards and backwards.

Example 1
Input: "abca"
Output: 1

Example 2
Input: "abcde"
Output: 2

Constraints
0 <= length(s) <= 100000', 'Mirror pairs are independent.', 'Compare opposite ends and count mismatches until the pointers meet. Each mismatched pair needs exactly one change.'),
  ('14cf9bdd-b1e9-49f9-bf86-eaad923e61c3', 'strings', 'easy', 'Vowel Conveyor', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Reverse only the subsequence of vowels a,e,i,o,u. Every consonant must stay at its original index.

Example 1
Input: "pilot"
Output: "polit"

Example 2
Input: "sky"
Output: "sky"

Constraints
0 <= length(s) <= 100000', 'Skip fixed letters at both ends.', 'Move two pointers inward to vowels and swap each pair. Convert a mutable character buffer back to a string.'),
  ('fabfc762-8da8-4cac-a8cf-27f41f9c0010', 'strings', 'medium', 'Two Channel Segment', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Find the length of the longest contiguous substring using at most two distinct letters. The empty string has length zero.

Example 1
Input: "eceba"
Output: 3

Example 2
Input: "aaaa"
Output: 4

Constraints
0 <= length(s) <= 100000', 'Track the number of active letters.', 'Expand a window, shrinking its left edge until at most two counts are positive. Record the largest valid width.'),
  ('7ae61a33-f32a-4ec6-9d96-cb6d40cdb507', 'strings', 'medium', 'Signal Cancellation', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Delete adjacent equal pairs repeatedly until none remain. Return the final string, including any cancellations created by prior deletions.

Example 1
Input: "abbaca"
Output: "ca"

Example 2
Input: "abba"
Output: ""

Constraints
0 <= length(s) <= 100000', 'Only the last surviving character touches the next one.', 'Use a stack. Pop a matching top or push the current letter. Each letter is pushed at most once.'),
  ('b6b22576-0fa8-4843-b7c4-0d590dcb8fd0', 'strings', 'medium', 'Isolated Alphabet Batches', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Split s into as many nonempty consecutive parts as possible with each letter confined to a single part. Return the part lengths in order.

Example 1
Input: "abaccd"
Output: [3,2,1]

Example 2
Input: "abca"
Output: [4]

Constraints
0 <= length(s) <= 100000', 'Where must the current part extend?', 'Precompute last occurrences. Extend the current boundary to the furthest last occurrence seen and cut when reached.'),
  ('b8fb1937-b323-4294-b8d9-77d1ea6bb456', 'strings', 'medium', 'Rebroadcast Unit', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Return the shortest string that can be repeated a positive integer number of times to form s. Return an empty string for empty input.

Example 1
Input: "xyzxyz"
Output: "xyz"

Example 2
Input: "ababa"
Output: "ababa"

Constraints
0 <= length(s) <= 100000', 'A repeated unit produces a long matching prefix and suffix.', 'Build the prefix function. For nonempty input use period n-pi[n-1] when it divides n, otherwise return s.'),
  ('7850882d-ee8a-4f0f-b17c-ca675db4fddb', 'strings', 'hard', 'Distinct Echo Count', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Count distinct nonempty substrings of s. Repeated occurrences of the same text count only once.

Example 1
Input: "aba"
Output: 5

Example 2
Input: "aaaa"
Output: 4

Constraints
0 <= length(s) <= 100000', 'Sorted suffixes share consecutive prefixes.', 'Build a suffix array and adjacent longest common prefixes. Subtract their sum from n(n+1)/2. Use radix sorting in prefix doubling for O(n log n).'),
  ('6c6d91c6-e742-4cac-be71-4beca07af223', 'strings', 'hard', 'Front Mirror Extension', 'Description
Input s is a string of lowercase English letters. Positions start at zero. Prepend the fewest letters needed to make s a palindrome. Return the completed string.

Example 1
Input: "abac"
Output: "cabac"

Example 2
Input: "abcd"
Output: "dcbabcd"

Constraints
0 <= length(s) <= 100000', 'Keep the longest palindromic prefix intact.', 'Compute the last prefix-function value on s plus a unique delimiter plus reversed s. Prepend the reverse of the uncovered suffix in O(n).'),
  ('4dec4434-a29c-4c08-8fe2-7d413531c703', 'sliding-window', 'easy', 'Quietest Minute Block', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Return the earliest start index of a window of length k with minimum sum.

Example 1
Input: [3,1,2,4],2
Output: 1

Example 2
Input: [1,1],1
Output: 0

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'Adjacent windows share k-1 values.', 'Initialize the first sum and slide by subtracting the outgoing reading and adding the incoming one. Keep the first minimum.'),
  ('bd0e9958-3a7b-43e6-8c48-04302e1fe825', 'sliding-window', 'easy', 'Distinct Parcel Counts', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Return the number of distinct labels in each length-k window from left to right.

Example 1
Input: [1,1,2,3],2
Output: [1,2,2]

Example 2
Input: [2,2],2
Output: [1]

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'Remove zero frequencies.', 'Maintain a frequency map for the current k labels and append its size after each slide.'),
  ('1c632da5-a6bc-434a-abcd-f62cf78503aa', 'sliding-window', 'easy', 'Recent Duplicate Alert', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Return true if equal readings occur at two different indices at most k positions apart.

Example 1
Input: [5,2,5],2
Output: true

Example 2
Input: [1,2,1],1
Output: false

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'The most recent occurrence is closest.', 'Store the latest index per value. Check its distance before replacing it, returning false if no pair qualifies.'),
  ('2584cba5-3af8-4919-a8bf-990699f5a6cf', 'sliding-window', 'medium', 'Shortest Funding Round', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Find the minimum length of a nonempty block with sum at least k. Return zero if no block qualifies.

Example 1
Input: [1,2,1,0],3
Output: 2

Example 2
Input: [0,0],2
Output: 0

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'All contributions are nonnegative.', 'Expand until the target is met, then shrink while valid and minimize the length. Each endpoint advances at most n times.'),
  ('0ca1107d-b9b8-49b5-b132-ee678d440ead', 'sliding-window', 'medium', 'Exactly K Active Slots', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Count nonempty windows containing exactly k nonzero readings. Zero padding creates additional windows.

Example 1
Input: [0,2,0],1
Output: 4

Example 2
Input: [1,1],2
Output: 1

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'Track cumulative active counts.', 'Seed zero once. Add the frequency of current active count minus k at each endpoint, then record the current count.'),
  ('edd4108d-0261-4733-afc2-f7d60657072b', 'sliding-window', 'medium', 'Window High Water Marks', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Return the maximum reading in every window of length k, in start order. Aim for linear time.

Example 1
Input: [4,2,5,1],2
Output: [4,5,5]

Example 2
Input: [2,2],1
Output: [2,2]

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'A newer larger value outlasts a smaller one.', 'Maintain decreasing candidate indices in a deque, dropping expired fronts and dominated backs. Read the front for complete windows.'),
  ('1405853b-6e4d-4cd2-92b4-d2707489bac2', 'sliding-window', 'medium', 'Balanced Sensor Band', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Find the maximum length of a window whose largest and smallest readings differ by at most k.

Example 1
Input: [1,3,5,4],2
Output: 3

Example 2
Input: [0,9],1
Output: 1

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'Maintain both extremes as the window moves.', 'Use increasing and decreasing deques. Advance left until max minus min is valid, then update the best width.'),
  ('2f3600fb-5099-4d9f-b0cc-a363c4ef8479', 'sliding-window', 'medium', 'Limited Label Inventory', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Count nonempty windows containing exactly k distinct labels.

Example 1
Input: [1,2,1],2
Output: 3

Example 2
Input: [3,3],1
Output: 3

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'Counting at most k is easier.', 'Subtract atMost(k-1) from atMost(k). Each pass shrinks until valid and adds the valid width at every right endpoint.'),
  ('c935e040-9fa2-4adc-b56c-f18d8a8652a9', 'sliding-window', 'hard', 'Moving Median Invoice', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. Return the lower median in each length-k window. For even k choose the smaller middle value.

Example 1
Input: [4,1,3,2],2
Output: [1,1,2]

Example 2
Input: [3,1,2],3
Output: [2]

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'Keep the lower half one element larger for odd sizes.', 'Use two ordered multisets with unique indices. Delete expired pairs and rebalance to ceil(k/2) lower elements. Output the lower maximum in O(log k) per slide.'),
  ('39eeb51a-f543-496b-97ab-893224509873', 'sliding-window', 'hard', 'Minimum Calibration Work', 'Description
Input is an integer array a of length n and an integer k. Use zero-based indices and contiguous windows. For every length-k window, return the minimum total unit increments or decrements to equalize its readings. Windows are independent.

Example 1
Input: [1,4,2,6],3
Output: [3,4]

Example 2
Input: [7,7],2
Output: [0]

Constraints
1 <= k <= n <= 100000
0 <= a[i] <= 1000000', 'An optimal target is a median.', 'Maintain ordered halves and their sums. For median m compute m*leftCount-leftSum+rightSum-m*rightCount after each rebalanced slide.'),
  ('707ee665-62e8-4502-abe7-c2993b244537', 'intervals', 'easy', 'Double Booking Check', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Return true if any two reservations overlap for positive time.

Example 1
Input: [[0,2],[2,5]]
Output: false

Example 2
Input: [[3,7],[2,4]]
Output: true

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'Order by arrival.', 'Sort by start. Any overlap implies an adjacent overlap, so check each start against the preceding end.'),
  ('a43fd835-cf63-491c-9ad5-de857a695aff', 'intervals', 'easy', 'Idle Time Ledger', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Return the total uncovered duration between the earliest start and latest end.

Example 1
Input: [[1,3],[5,7]]
Output: 2

Example 2
Input: [[2,8],[3,4]]
Output: 0

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'A nested range never moves the frontier back.', 'Sort by start and accumulate positive gaps beyond the greatest end seen. Extend the frontier with max.'),
  ('000add18-2dfd-4fb9-94ce-c66d65e46b6b', 'intervals', 'medium', 'Continuous Stream Blocks', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Return the sorted union as maximal uninterrupted intervals. Merge touching intervals as well as overlapping ones.

Example 1
Input: [[2,5],[1,2],[7,9]]
Output: [[1,5],[7,9]]

Example 2
Input: [[1,4],[2,3]]
Output: [[1,4]]

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'A touching boundary leaves no downtime.', 'Sort by start. Extend the last output end when the next start is at most that end, otherwise append.'),
  ('071cfc11-5962-40e7-a33c-4a7716ee7d35', 'intervals', 'medium', 'Smallest Dock Fleet', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Each reservation needs an exclusive dock for its full duration. Return the minimum number of docks needed.

Example 1
Input: [[1,4],[2,5],[4,6]]
Output: 2

Example 2
Input: [[0,1],[1,2]]
Output: 1

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'Departures free capacity immediately.', 'Sweep signed events ordered by time with departures first. The peak concurrent count is necessary and sufficient.'),
  ('e06649b4-1e67-4bf6-84a5-c17590c70894', 'intervals', 'medium', 'Festival Itinerary', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Return the maximum number of nonoverlapping performances one visitor can attend in full.

Example 1
Input: [[0,5],[1,2],[2,4]]
Output: 2

Example 2
Input: [[0,3],[1,4]]
Output: 1

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'Which finish leaves the most options?', 'Sort by increasing end and accept each compatible interval. An exchange argument replaces the first optimum choice with the earliest finish.'),
  ('2ec2000d-a6aa-4ad7-947e-dbc42cef0672', 'intervals', 'medium', 'Inspection Timestamps', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Return the fewest integer timestamps needed so every interval contains at least one chosen timestamp.

Example 1
Input: [[1,4],[3,6],[6,7]]
Output: 2

Example 2
Input: [[0,2],[2,3]]
Output: 2

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'The end itself is excluded.', 'Sort by end and choose end-1 whenever the last chosen time precedes the current start. This latest possible choice covers the most future starts.'),
  ('556a8094-b68f-4999-8b94-e7efd093c3ad', 'intervals', 'medium', 'Exclusive Airtime', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Return the total duration covered by exactly one interval. Duplicate intervals represent separate broadcasts.

Example 1
Input: [[1,4],[2,6]]
Output: 3

Example 2
Input: [[1,2],[1,2]]
Output: 0

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'Count active intervals between consecutive events.', 'Group endpoint deltas by time. Before applying each delta add the preceding gap only if the active count was one.'),
  ('8d521dba-e987-41bf-a986-ecfa5092f23f', 'intervals', 'medium', 'Redundant Permit Count', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Count intervals fully contained in another interval. Identical intervals each count as contained when duplicated.

Example 1
Input: [[1,5],[2,4],[1,5]]
Output: 3

Example 2
Input: [[1,2],[2,4]]
Output: 0

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'Process equal starts longest first.', 'Group duplicates, sort by start ascending and end descending. Count whole groups if duplicated or covered by the maximum previous end.'),
  ('74251224-df29-4eb5-88dd-215264db8550', 'intervals', 'hard', 'Maximum Paid Hours', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Choose nonoverlapping bookings to maximize the sum of their durations. Partial bookings earn nothing.

Example 1
Input: [[0,4],[1,3],[3,6]]
Output: 5

Example 2
Input: [[1,2],[2,3]]
Output: 2

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'A long booking can outweigh several short ones.', 'Sort by end. For each prefix compare skipping the last booking with its duration plus the best prefix ending by its start, found by binary search.'),
  ('5932b38b-5f1c-4a52-a9ae-56166fb8cb67', 'intervals', 'hard', 'Overlapping Pair Score', 'Description
Input is a list of n nonempty half-open intervals [start,end). Touching endpoints do not overlap. Times are integers. Sum the overlap duration over all unordered pairs of distinct bookings. Return the result modulo 1000000007.

Example 1
Input: [[0,4],[1,3],[2,5]]
Output: 5

Example 2
Input: [[0,1],[1,2]]
Output: 0

Constraints
1 <= n <= 100000
0 <= start < end <= 1000000000', 'How many pairs cover a segment with c active bookings?', 'Sweep grouped endpoint deltas. Multiply each segment length by c(c-1)/2, reducing the pair count modulo the modulus before multiplying to avoid overflow.'),
  ('31f5a2ca-5fbc-4acd-8f18-5474660421a0', 'trees', 'easy', 'Signal Tower Height', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Return the greatest depth of any leaf.

Example 1
Input: [5,2,8,null,4]
Output: 2

Example 2
Input: [7]
Output: 0

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'Each layer adds one edge.', 'Breadth-first search counts nonempty levels. Subtract one for the root depth.'),
  ('38e4f22a-8107-4909-888e-39cd8bfc56a4', 'trees', 'easy', 'Left Exit Toll', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Sum the values of leaves that are left children. A lone root contributes nothing.

Example 1
Input: [1,2,3]
Output: 2

Example 2
Input: [4]
Output: 0

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'Carry the incoming direction.', 'Traverse with a stack of node and side pairs. Add only left children with no descendants.'),
  ('9407cbdf-0b59-4e9d-ab69-c3a958e23132', 'trees', 'easy', 'Layer Champions', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Return the maximum value at each depth from the root down.

Example 1
Input: [4,1,5,7]
Output: [4,5,7]

Example 2
Input: [-2,-5]
Output: [-2,-5]

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'Do not initialize a maximum to zero.', 'Process fixed queue layers and initialize each maximum from its first value. Enqueue real children in O(n) total time.'),
  ('a37845f5-968a-47d7-8753-5e2789fb3e48', 'trees', 'easy', 'Folded Antenna', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Return whether the left and right subtrees mirror each other in both shape and values.

Example 1
Input: [1,2,2,3,null,null,3]
Output: true

Example 2
Input: [1,2,2,3,null,3]
Output: false

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'Compare outside children together.', 'Queue pairs of opposite nodes, accepting two nulls and rejecting a missing partner or unequal values. Pair left with right and vice versa.'),
  ('22d27dc9-75bb-4118-8db9-503923fdc96f', 'trees', 'medium', 'Skyline From the East', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Return the rightmost visible value at every depth, top to bottom.

Example 1
Input: [1,2,3,4]
Output: [1,3,4]

Example 2
Input: [5,null,8]
Output: [5,8]

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'A left branch can outlive the right one.', 'Traverse levels left to right, recording the last element of each nonempty level.'),
  ('aa65763f-ba99-4d25-b8cf-f436614235ff', 'trees', 'medium', 'Longest Relay Route', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Return the largest distance between any two nodes. The route need not pass through the root.

Example 1
Input: [1,2,3,4,5]
Output: 3

Example 2
Input: [9]
Output: 0

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'At a turning node combine both branch heights.', 'Use iterative postorder. Store node heights in nodes and maximize the sum of child heights at every node. Empty height is zero.'),
  ('28b9dbc2-92c4-4305-8cfd-b82ff112e7df', 'trees', 'medium', 'Ancestor Temperature Swing', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Return the largest absolute difference between a node and any ancestor. Return zero for one node.

Example 1
Input: [8,3,10,1]
Output: 7

Example 2
Input: [4,4]
Output: 0

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'Only path extremes matter.', 'Pass path minimum and maximum down a DFS stack. Maximize their difference along each route without mixing branches.'),
  ('7811a6f2-c941-4d0a-84c6-f8b47eef7235', 'trees', 'medium', 'Perfect Search Ordering', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Return whether every node is strictly larger than all values in its left subtree and strictly smaller than all values in its right subtree.

Example 1
Input: [3,1,5,null,4]
Output: false

Example 2
Input: [2,1,3]
Output: true

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'Local child comparisons miss distant violations.', 'Use iterative inorder traversal and reject any value less than or equal to the previous visited value.'),
  ('fad81e75-0b6e-458f-98a2-10e29e9f27e6', 'trees', 'hard', 'Most Valuable Trail', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. Return the maximum node sum of a nonempty simple path. Endpoints may coincide and the trail can turn at any node.

Example 1
Input: [-5,4,6]
Output: 6

Example 2
Input: [2,3,4]
Output: 9

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'Only one downward branch can extend to a parent.', 'In postorder clamp negative child gains to zero. Update the global best with both gains plus node value and return only the larger gain plus value. Initialize best below all values.'),
  ('a45fb40b-d343-48a5-8d11-fe5c0eba2bab', 'trees', 'hard', 'Night Watch Cameras', 'Description
Input is a binary tree in level order. A null marker skips a child of a real node. Depth starts at zero and path lengths count edges. A camera covers its node, its parent and its immediate children. Return the fewest cameras covering the whole tree.

Example 1
Input: [1,2,3]
Output: 1

Example 2
Input: [1,2,null,3,null,4]
Output: 2

Constraints
1 <= nodes <= 100000
-10000 <= value <= 10000', 'Delay camera placement until a child needs help.', 'Process postorder states uncovered, covered and camera. Place a camera for any uncovered child, otherwise mark covered only with a camera child. Cover a remaining uncovered root.'),
  ('e1c41b09-cbe6-48ea-ad79-2e48ce458b5c', 'graphs', 'easy', 'Silent Destinations', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Return all vertices with no outgoing edge in ascending order. Include isolated vertices.

Example 1
Input: 4,[[0,1],[1,2]]
Output: [2,3]

Example 2
Input: 1,[[0,0]]
Output: []

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Mark the first endpoint.', 'Mark every edge source, then enumerate unmarked vertices in index order.'),
  ('31f85156-1033-4573-a5aa-212b1921c198', 'graphs', 'easy', 'Two Hop Broadcast', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Count vertices other than zero reachable from zero in at most two edges. Count each vertex once.

Example 1
Input: 4,[[0,1],[1,2],[0,2]]
Output: 2

Example 2
Input: 2,[]
Output: 0

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Limit the search depth.', 'Run BFS starting with zero marked. Expand depths zero and one only, counting first discoveries.'),
  ('37ffab23-0b9b-4168-af39-273c60a169a6', 'graphs', 'medium', 'Courier Transfers', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Return the fewest edges from vertex zero to vertex n-1 or -1 when no route exists.

Example 1
Input: 3,[[0,1],[1,2]]
Output: 2

Example 2
Input: 2,[[1,0]]
Output: -1

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Every edge has equal cost.', 'Use BFS with distance zero at source and -1 elsewhere. Assign distance on enqueue to avoid revisits.'),
  ('b67eccf1-3db0-466d-82b7-f3d2e8befc71', 'graphs', 'medium', 'Build Wave Count', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Every edge means the source must finish before the target starts. Each task takes one round with unlimited workers. Return minimum rounds or -1 for a cycle.

Example 1
Input: 4,[[0,2],[1,2],[2,3]]
Output: 3

Example 2
Input: 2,[[0,1],[1,0]]
Output: -1

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Start a wave with all currently unblocked tasks.', 'Run Kahn processing in layers. Count rounds and return -1 unless all n tasks are processed.'),
  ('59e09063-15fe-442b-afdd-badab47b7d65', 'graphs', 'medium', 'Smallest Build Order', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Return the lexicographically smallest vertex ordering placing every source before its target. Return [] if impossible.

Example 1
Input: 3,[[2,0]]
Output: [1,2,0]

Example 2
Input: 1,[[0,0]]
Output: []

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Choose the smallest available vertex each time.', 'Store zero-indegree vertices in a min heap. Pop, append and decrement successor indegrees. Reject incomplete results.'),
  ('59d1d5fe-cf68-4556-aa7b-a33a186fdf97', 'graphs', 'medium', 'Disconnected Districts', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Ignoring edge direction, count connected components including isolated vertices.

Example 1
Input: 5,[[0,1],[2,1],[4,3]]
Output: 2

Example 2
Input: 3,[]
Output: 3

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Each successful union reduces the count.', 'Start n disjoint sets. Union endpoints by size with path compression and decrement the count only when roots differ.'),
  ('85c7fe7b-05db-4b55-add1-9f2668d7010b', 'graphs', 'medium', 'Two Shift Assignment', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Every directed pair requires its endpoints to work opposite shifts. Return whether a valid assignment exists.

Example 1
Input: 3,[[0,1],[1,2],[2,0]]
Output: false

Example 2
Input: 4,[[2,0],[3,1]]
Output: true

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Direction does not affect disagreement.', 'Build undirected adjacency. Two-color every component by BFS and reject same-color neighbors, including self-loops.'),
  ('74d832d4-2059-4f2d-9d18-15e0dca9ad7d', 'graphs', 'hard', 'Safe Shutdown Nodes', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Return in ascending order all vertices from which every possible walk eventually terminates at a sink. A walk must keep moving while possible.

Example 1
Input: 4,[[0,1],[1,1],[2,3]]
Output: [2,3]

Example 2
Input: 2,[]
Output: [0,1]

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Remove guaranteed terminal nodes first.', 'Queue all sinks and decrement predecessor outdegrees via reversed edges. Vertices reduced to zero are safe. Enumerate them in sorted index order.'),
  ('d520b08c-6b25-4104-a57e-e06370062734', 'graphs', 'hard', 'Reverse Route Budget', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. An edge costs zero to follow forwards and one to traverse backwards. Return minimum cost from zero to n-1 or -1 if disconnected.

Example 1
Input: 3,[[1,0],[1,2]]
Output: 1

Example 2
Input: 3,[[1,2]]
Output: -1

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Only two possible edge costs exist.', 'Add reverse arcs of cost one and run 0-1 BFS. Push improved zero-cost neighbors to the front and unit-cost neighbors to the back.'),
  ('a5028151-f577-41c7-9e19-0f603941973e', 'graphs', 'hard', 'Minimum Broadcast Seeds', 'Description
Input is n and an edge list of directed pairs [u,v] from u to v. Vertices are numbered 0 through n-1. Edges are distinct and self-loops are allowed. Choose the fewest starting vertices so that following directed edges from these starts reaches everyone. Return that minimum count.

Example 1
Input: 4,[[0,1],[1,0],[1,2],[3,2]]
Output: 2

Example 2
Input: 2,[[0,1],[1,0]]
Output: 1

Constraints
1 <= n <= 100000
0 <= edges <= 200000', 'Collapse mutually reachable groups.', 'Compute strongly connected components using iterative Kosaraju. Mark components with incoming edges from another component. Each unmarked component requires and suffices with one seed.'),
  ('a188be39-7bd3-49b1-9a9d-59a28a7e11b1', 'dynamic-programming', 'easy', 'Alternating Rest Days', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Select any positions with no two adjacent. Return the maximum total reward.

Example 1
Input: [2,7,4,5]
Output: 12

Example 2
Input: [0]
Output: 0

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'Taking today excludes yesterday.', 'For each prefix choose max of previous best and current plus best two positions back. Keep two rolling totals.'),
  ('b43796f5-7825-46ca-a259-f2ed5a052c5d', 'dynamic-programming', 'easy', 'Toll Staircase', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Start on step zero, pay its reward value as a toll and move one or two positions each turn. Pay every visited toll. Return minimum cost to land exactly on the last step.

Example 1
Input: [2,9,1]
Output: 3

Example 2
Input: [4]
Output: 4

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'Which steps can precede each landing?', 'Initialize first toll and sum of first two if present. Each subsequent cost equals its toll plus the smaller of the two previous costs.'),
  ('31e947c0-a3b1-4565-8013-b2d7c720d355', 'dynamic-programming', 'medium', 'Festival Ring', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Select nonadjacent positions on a circle to maximize total reward. First and last are adjacent when n exceeds one. Return the best sum.

Example 1
Input: [6,1,6]
Output: 6

Example 2
Input: [2,4,3,5]
Output: 9

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'At least one endpoint must be omitted.', 'Handle one position directly. Run linear nonadjacent DP on each range excluding one endpoint and take the larger result.'),
  ('f1c4711f-bcc4-41ab-b5ff-704c9affedde', 'dynamic-programming', 'medium', 'Jump Ticket Count', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. At i jump forward by any positive distance at most a[i]. Return the fewest jumps from zero to the last position or -1 if impossible.

Example 1
Input: [2,3,1,1,4]
Output: 2

Example 2
Input: [1,0,2]
Output: -1

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'Compress reachable positions into layers.', 'Scan each reachable layer tracking furthest reach. Count a jump when crossing the layer boundary and reject stalled progress. A single position needs zero.'),
  ('d4e0837e-b983-412e-b3ff-4112785daa6d', 'dynamic-programming', 'medium', 'Increasing Milestones', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Return the length of a longest strictly increasing subsequence. Selected positions need not be adjacent.

Example 1
Input: [3,1,2,2,5]
Output: 3

Example 2
Input: [4,4]
Output: 1

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'Keep the smallest possible tail for each length.', 'Binary search the first tail at least the value and replace it, appending if none exists. The number of tails is the answer in O(n log n).'),
  ('6e4cf9c5-47ac-42ab-839a-58eb3fa1fc4b', 'dynamic-programming', 'medium', 'Zigzag Rewards', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Find the longest subsequence whose successive differences are nonzero and alternate sign. Return its length. One value is valid.

Example 1
Input: [1,5,3,4]
Output: 4

Example 2
Input: [1,1,2]
Output: 2

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'Track whether the last move rose or fell.', 'Initialize up and down to one. On an adjacent rise set up to down+1, on a fall set down to up+1. Equal neighbors have no effect.'),
  ('41dca6b3-01a2-49f5-93d9-795cae0c7a92', 'dynamic-programming', 'medium', 'Coupon Exchange', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Taking a value earns that value for every occurrence and forbids taking either neighboring integer value. Return the largest reward over chosen distinct values.

Example 1
Input: [2,2,3,4]
Output: 8

Example 2
Input: [1,1,1,2]
Output: 3

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'Combine duplicates into one choice.', 'Sum points per value then run nonadjacent DP over integer values through the maximum. Missing values give zero points.'),
  ('0e2cdf37-d138-4caf-8626-0ccea846a6d5', 'dynamic-programming', 'medium', 'Single Trade Return', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Treat rewards as daily prices. Buy once then sell on a later day, or skip trading. Return the maximum profit after paying a fee of two at sale.

Example 1
Input: [5,1,7,2]
Output: 4

Example 2
Input: [3,2]
Output: 0

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'Track the cheapest earlier day.', 'Maintain a prefix minimum and maximize current minus minimum minus two against zero. Use one pass.'),
  ('57798dd6-21b6-4343-8313-8d14165f3fe5', 'dynamic-programming', 'hard', 'Cooldown Trading Desk', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Complete any number of buy and sell pairs in order, holding at most one unit. After a sale skip the entire next day. Return maximum realized profit starting empty.

Example 1
Input: [1,2,3,0,2]
Output: 3

Example 2
Input: [5,4]
Output: 0

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'A sale and a free day have different futures.', 'Track holding, sold today and resting states. New hold is max(old hold, old rest-price), sold is old hold+price, rest is max(old rest, old sold). Return best nonholding state.'),
  ('669834c9-4630-4eec-b052-0bb96b9e35d8', 'dynamic-programming', 'hard', 'Increasing Route Multiplicity', 'Description
Input is an array a of n integer rewards. Positions are numbered from zero. Count index-distinct strictly increasing subsequences of maximum length. Return the count modulo 1000000007.

Example 1
Input: [1,3,2,4]
Output: 2

Example 2
Input: [2,2,2]
Output: 3

Constraints
1 <= n <= 100000
0 <= a[i] <= 1000000', 'Merge equal optimal lengths by adding counts.', 'Compress values. Query a Fenwick tree of best length and count on strictly smaller ranks. Extend with base count one and merge at current rank, summing counts on equal lengths.'),
  ('dcc676ed-ab1c-43ee-ac9f-406c65b4dd04', 'matrix', 'easy', 'Active Perimeter', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Return the number of unit sides of active cells bordering zero or the outside of the grid. Include inner holes.

Example 1
Input: [[1,1],[1,0]]
Output: 8

Example 2
Input: [[0]]
Output: 0

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Shared sides are internal.', 'Add four per active cell and subtract two for each active neighbor above or to the left.'),
  ('372866ae-1bb7-4a4a-9702-f44aa0193787', 'matrix', 'easy', 'Busiest Scan Line', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Return the earliest row index with the largest number of active cells.

Example 1
Input: [[0,1],[1,1]]
Output: 1

Example 2
Input: [[0],[0]]
Output: 0

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Preserve ties by updating only on improvement.', 'Count ones per row and retain the first maximum, starting below zero.'),
  ('c6765a80-3211-48d5-865e-c7cb81cede18', 'matrix', 'easy', 'Quarter Turn Display', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Return a new grid rotated ninety degrees clockwise. Rectangular inputs swap dimensions.

Example 1
Input: [[1,0,0],[1,1,0]]
Output: [[1,1],[1,0],[0,0]]

Example 2
Input: [[1],[0]]
Output: [[0,1]]

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Where does the top-left corner move?', 'Allocate columns by rows and place input (r,c) at (c,rows-1-r).'),
  ('a1335832-11dd-4ab7-9a15-8cfe624aac7c', 'matrix', 'medium', 'Independent Power Zones', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Count groups of active cells connected through active neighbors. Diagonals alone do not connect zones.

Example 1
Input: [[1,0],[0,1]]
Output: 2

Example 2
Input: [[1,1,1]]
Output: 1

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Each new flood fill starts a group.', 'Scan each cell. For each unseen one increment count and flood fill with a queue, marking on enqueue.'),
  ('798efd98-5f0e-4e6f-a331-9947e5c24514', 'matrix', 'medium', 'Inland Panel Count', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Count active cells with no active path to any outer boundary cell. Boundary cells themselves never qualify.

Example 1
Input: [[0,0,0],[0,1,0],[0,0,0]]
Output: 1

Example 2
Input: [[1]]
Output: 0

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Start from the edges instead of each interior cell.', 'Flood fill from every boundary one. Count unvisited ones after the traversal.'),
  ('747c44eb-73c4-4a28-af1f-32f265bf590f', 'matrix', 'medium', 'Nearest Charging Station', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. For every cell return its minimum number of steps to a one. Both zeros and ones are traversable. Use -1 everywhere if no station exists.

Example 1
Input: [[1,0],[0,0]]
Output: [[0,1],[1,2]]

Example 2
Input: [[0]]
Output: [[-1]]

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'All stations can start simultaneously.', 'Initialize distance -1 and seed a queue with all ones at zero. Assign unvisited neighbors the popped distance plus one.'),
  ('e6031146-cf67-478d-b460-37e4c858e00c', 'matrix', 'medium', 'Safe Delivery Paths', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Count paths from top left to bottom right using only right and down moves through zeros. Blocked endpoints give zero. Return the count modulo 1000000007.

Example 1
Input: [[0,0],[1,0]]
Output: 1

Example 2
Input: [[1]]
Output: 0

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Only two cells can feed each open cell.', 'Seed the first column slot with one. Scan row by row resetting blocked slots to zero and adding left counts to open slots modulo the modulus.'),
  ('b2fdd4eb-7fdb-4c87-a1f9-c9576406d87c', 'matrix', 'medium', 'Largest Lit Square', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Return the area of the largest axis-aligned square made entirely of ones, or zero if absent.

Example 1
Input: [[1,1,0],[1,1,1]]
Output: 4

Example 2
Input: [[0,1]]
Output: 1

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Consider squares ending at the current cell.', 'At a one set the side to one plus the minimum of top, left and upper-left sides. Zero resets it. Square the maximum side.'),
  ('3c996559-3c40-42df-9982-dbce8abf2e74', 'matrix', 'hard', 'Largest Lit Rectangle', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Return the maximum area of an axis-aligned rectangle containing only ones. Return zero when no light is active.

Example 1
Input: [[1,0,1],[1,1,1]]
Output: 3

Example 2
Input: [[1,1],[1,1]]
Output: 4

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Each bottom row defines a histogram.', 'Accumulate consecutive heights per column. For each row use a monotone stack with a trailing zero to compute largest histogram area in linear time.'),
  ('f88fa68f-fb72-4b15-b394-fd9d6ab0eb96', 'matrix', 'hard', 'Bridge One Missing Panel', 'Description
Input is a nonempty rectangular binary grid g. Ones are active cells. Neighbors share an edge unless specified. Coordinates are zero-based [row,column]. Change at most one zero to one. Return the largest possible number of active cells in a single connected component.

Example 1
Input: [[1,0],[0,1]]
Output: 3

Example 2
Input: [[1,1]]
Output: 2

Constraints
1 <= rows <= 500
1 <= columns <= 500
g[r][c] in {0,1}', 'Do not count the same adjacent component twice.', 'Label active components and record sizes. For each zero add one to the sum of distinct neighboring component sizes. Include the largest unchanged component.'),
  ('47da36a0-400a-4868-8b03-da6d2ff67601', 'linked-list', 'easy', 'First Half Tail', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Return the value of the middle node, choosing the earlier middle for even lengths. Return null for an empty list.

Example 1
Input: [1,8,3,4]
Output: 8

Example 2
Input: []
Output: null

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'Give the faster pointer a head start.', 'Start slow at head and fast at the second node if present. Advance one and two while fast has a successor. Return slow value or null.'),
  ('4d4ec267-0d5d-44ee-9f01-5a72949d9ed4', 'linked-list', 'easy', 'Collapse Neighbor Copies', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Keep the first node of each maximal equal run and remove later nodes in that run. Equal values separated by another value must remain.

Example 1
Input: [2,2,3,2]
Output: [2,3,2]

Example 2
Input: []
Output: []

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'Stay at the current node after deletion.', 'Bypass an equal successor or advance otherwise. Each iteration removes or passes one node, so time is linear.'),
  ('746e2b95-7b08-4ec7-bf46-c57f32231316', 'linked-list', 'easy', 'Strip Negative Balances', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Remove all nodes with negative values and return the remaining list in original order.

Example 1
Input: [-2,1,-1,0]
Output: [1,0]

Example 2
Input: [-1]
Output: []

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'The original head might not survive.', 'Use a dummy predecessor. Skip negative successors and advance only across kept nodes. Return dummy.next.'),
  ('8fb81f82-ba09-4965-9a98-72c050eae75c', 'linked-list', 'medium', 'Adjacent Seat Exchange', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Swap nodes in consecutive pairs without changing stored values. Leave a final unpaired node in place.

Example 1
Input: [1,2,3,4,5]
Output: [2,1,4,3,5]

Example 2
Input: [4]
Output: [4]

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'Save the node following each pair.', 'Use a sentinel predecessor, redirect first to after second, second to first and predecessor to second. Advance predecessor to the old first.'),
  ('8351f817-6c4b-47ab-9340-8c6989d29a5d', 'linked-list', 'medium', 'Odd Seats First', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Relink nodes at one-based odd positions before those at even positions. Preserve order within both groups.

Example 1
Input: [6,3,2,1,4]
Output: [6,2,4,3,1]

Example 2
Input: [2,1]
Output: [2,1]

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'Group by position rather than stored value.', 'Save the even head. Advance odd and even tails by bypassing each other, then append the even chain to the odd tail.'),
  ('9bf40b41-29cb-46a8-895b-b5c67ae45303', 'linked-list', 'medium', 'Mirrored Manifest', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Return whether the list reads identically in both directions. Restore the original links before returning. Use constant extra space. Empty is symmetric.

Example 1
Input: [1,2,2,1]
Output: true

Example 2
Input: [1,2]
Output: false

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'Compare two forward walks after reversing half.', 'Locate the first half tail, reverse the second half, compare all corresponding values, then reverse back and reconnect before returning.'),
  ('ed68abd4-ec4e-4da0-a30b-04b39a2cc294', 'linked-list', 'medium', 'End Interleaving', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Relink the list in first, last, second, second-last order until every node appears exactly once.

Example 1
Input: [1,2,3,4,5]
Output: [1,5,2,4,3]

Example 2
Input: []
Output: []

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'Build a backwards stream from the second half.', 'Split after the earlier middle for even length, reverse the second half, then weave the halves saving both next links before each insertion.'),
  ('ea25ca07-e2d8-4653-978a-72f078121e5c', 'linked-list', 'medium', 'Future Record Filter', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Remove every node having a strictly larger value somewhere to its right. Keep ties in original order.

Example 1
Input: [5,2,8,3,3]
Output: [8,3,3]

Example 2
Input: [-2,-1]
Output: [-1]

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'A suffix becomes a prefix after reversal.', 'Reverse the list and keep nodes at least as large as the running maximum. Prepend survivors to restore order. O(n) time and constant auxiliary space.'),
  ('89889141-9707-427c-b3b8-1663ad086b65', 'linked-list', 'hard', 'Stable Parcel Sort', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Sort nodes by increasing value. Equal values must keep their original node order. Use O(n log n) time and constant auxiliary storage including call stack.

Example 1
Input: [4,2,1,3]
Output: [1,2,3,4]

Example 2
Input: [2,2,-1]
Output: [-1,2,2]

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'Perform merge passes without recursion.', 'Count nodes. Double run width from one and cut and merge adjacent runs, preferring left ties. Track the merged tail to reconnect in linear time per pass.'),
  ('2f15a8b9-76ca-4ecd-81fd-04d23c167b41', 'linked-list', 'hard', 'Growing Batch Reversal', 'Description
Input is the head of a finite singly linked list. Examples show node values in traversal order, with [] for null. For list outputs return the head and reuse existing nodes. Partition consecutive nodes into batches of intended sizes 1,2,3 and so on. The final batch may be short. Reverse each batch whose actual length is even.

Example 1
Input: [1,2,3,4,5]
Output: [1,3,2,5,4]

Example 2
Input: [1,2]
Output: [1,2]

Constraints
0 <= nodes <= 100000
-1000000 <= value <= 1000000', 'Measure the last batch before deciding.', 'Scan up to the intended length saving the successor. Reverse even batches toward that successor and reconnect both ends. Pass over odd batches. Each node is visited at most twice.'),
  ('05c61d59-0a30-427d-a17b-92d7a8703f5a', 'binary-search', 'easy', 'Earliest Release Slot', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. The array is sorted in nondecreasing order. Return the first index whose value is at least k, or n if none. Use logarithmic time.

Example 1
Input: [1,3,3,6],3
Output: 1

Example 2
Input: [2],4
Output: 1

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'Keep n as a valid sentinel.', 'Binary search a half-open range. Move high to mid on values at least k and low to mid+1 otherwise.'),
  ('270b3db0-a6eb-4c5c-915d-5e7320d0f2b6', 'binary-search', 'easy', 'Repeated Ticket Count', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. The array is sorted in nondecreasing order. Count the occurrences of k in logarithmic time.

Example 1
Input: [1,2,2,2,9],2
Output: 3

Example 2
Input: [1,3],2
Output: 0

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'Find both edges of the block.', 'Subtract the first index at least k from the first index strictly greater than k. Both bounds may equal n.'),
  ('6c9169df-e019-4e1b-b453-afc675ce2ae3', 'binary-search', 'easy', 'Closest Label', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. The array is sorted in nondecreasing order. Return the value closest to k, preferring the smaller value on ties. Use logarithmic time.

Example 1
Input: [1,5,8],3
Output: 1

Example 2
Input: [6],1
Output: 6

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'Only insertion neighbors can win.', 'Find lower bound of k, handle missing neighbors, then compare distances choosing the predecessor on equality.'),
  ('57b35cc5-7254-49dd-b818-bd3e8213c779', 'binary-search', 'medium', 'Rotated Shelf Lookup', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. A strictly increasing array was cyclically shifted. Find the index of k or -1 if absent in logarithmic time.

Example 1
Input: [7,9,1,3,5],3
Output: 3

Example 2
Input: [4,1,2],7
Output: -1

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'At least one half is sorted.', 'Check midpoint for equality, identify the sorted half via endpoints and retain it only when its value range contains k.'),
  ('2ee51763-47a2-49e4-ae54-71914ccff7dc', 'binary-search', 'medium', 'Missing Serial Number', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. The array is strictly increasing. Return the kth missing positive integer, counting from one. Use logarithmic time.

Example 1
Input: [2,3,7],3
Output: 5

Example 2
Input: [1,2],2
Output: 4

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'How many positives are absent before index i?', 'Binary search the first index i where a[i]-i-1 reaches k, default n. Return k+i because exactly i present numbers precede the answer.'),
  ('fbeed505-25d3-4441-88fc-ff14643adf8a', 'binary-search', 'medium', 'Printer Speed Limit', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. Each entry is a separate job. A printer completes up to p pages per hour on one job and cannot switch jobs mid-hour. Return the smallest positive integer p finishing within k hours, or -1 if impossible.

Example 1
Input: [3,6,7],5
Output: 4

Example 2
Input: [1,1],1
Output: -1

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'Increasing speed cannot increase required hours.', 'Reject k below n. Binary search from one to max pages for first speed with sum of ceiling divisions at most k. Accumulate in 64 bits.'),
  ('2bd14403-5fd2-4be9-84cd-54e875e12a39', 'binary-search', 'medium', 'Daily Freight Capacity', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. Ship packages in array order within k days. Each day takes a consecutive group of whole packages with total weight at most capacity. Return the smallest feasible integer capacity.

Example 1
Input: [3,2,2,4],2
Output: 6

Example 2
Input: [5,1],1
Output: 6

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'Fill each day as far as possible.', 'Binary search between maximum and 64-bit total weight. Greedily count days by starting a new one when the next package would overflow.'),
  ('dda4f0d1-9b06-494d-975b-16011f61e5fc', 'binary-search', 'medium', 'Uniform Cable Cut', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. Cut the cables into at least k pieces of one common positive integer length. Scraps may be discarded but never joined. Return maximum length or zero if impossible.

Example 1
Input: [5,9],3
Output: 4

Example 2
Input: [1,1],3
Output: 0

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'A shorter cut never yields fewer pieces.', 'Binary search the last length with sum of floor divisions at least k. Use zero as a sentinel without dividing by it and sum in 64 bits.'),
  ('63964b23-9409-4593-aff0-780430c10ae2', 'binary-search', 'hard', 'Maximum Station Spacing', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. Values are distinct candidate coordinates. Choose k sites maximizing the minimum pairwise distance. Return this distance or zero for k less than two or greater than n.

Example 1
Input: [1,2,8,4,9],3
Output: 3

Example 2
Input: [3,5],3
Output: 0

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'For a proposed gap choose each site as early as possible.', 'Sort coordinates. Binary search the largest feasible gap using greedy placement from the leftmost point. Earlier placements leave at least as much room for later ones.'),
  ('e842e79f-eb52-473e-85c0-e8a7be246169', 'binary-search', 'hard', 'Pair Gap Rank', 'Description
Input is an array a of n positive integers and a positive integer k. Positions start at zero. Form the absolute differences for all index pairs i less than j. Return the kth smallest difference with multiplicity or -1 if there are fewer than k pairs.

Example 1
Input: [1,3,1],2
Output: 2

Example 2
Input: [4,4,4],3
Output: 0

Constraints
1 <= n <= 100000
1 <= a[i] <= 1000000000
1 <= k <= 1000000000', 'Count pairs within a threshold instead of enumerating them.', 'Sort and binary search the first distance with at least k qualifying pairs. Use two pointers to add right-left for each right endpoint. Use 64-bit pair counts.')
)
insert into public.questions (
  id, category_id, title, body, expected_answer, rubric, difficulty, tags, company_tags,
  estimated_minutes, hint, model_answer_summary, is_premium, is_published
)
select p.id::uuid, c.id, p.title, p.body, p.answer,
  rubric.value, p.level, array['dsa',p.topic], array[]::text[],
  case p.level when 'easy' then 15 when 'medium' then 30 else 45 end,
  p.hint, p.answer, false, true
from problems p cross join rubric cross join public.categories c
where c.slug = 'dsa'
on conflict (id) do nothing;
