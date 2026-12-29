import type { Question } from "../types";

export type CodeLanguage = "typescript" | "javascript" | "python" | "sql" | "cpp" | "c" | "java" | "go";

export type QuestionContext = Pick<Question, "title" | "categories" | "tags"> | null | undefined;

export const getDefaultLanguageForQuestion = (question?: QuestionContext): CodeLanguage => {
  const slug = question?.categories?.slug?.toLowerCase() ?? "";
  const title = question?.title?.toLowerCase() ?? "";
  if (slug === "database" || title.startsWith("sql:") || question?.tags?.includes("sql")) {
    return "sql";
  }
  return "typescript";
};

const twoSumTemplates: Record<CodeLanguage, string> = {
  typescript: `function twoSum(nums: number[], target: number): number[] {
  // TODO: return indices [i, j] such that nums[i] + nums[j] === target
  void nums;
  void target;
  return [];
}

console.log(JSON.stringify(twoSum([2, 7, 11, 15], 9)));
`,
  javascript: `function twoSum(nums, target) {
  // TODO: return indices [i, j] such that nums[i] + nums[j] === target
  return [];
}

console.log(JSON.stringify(twoSum([2, 7, 11, 15], 9)));
`,
  python: `from typing import List


def two_sum(nums: List[int], target: int) -> List[int]:
    # TODO: return indices [i, j] such that nums[i] + nums[j] == target
    return []


if __name__ == "__main__":
    print(two_sum([2, 7, 11, 15], 9))
`,
  sql: `-- Two Sum in SQLite
CREATE TABLE nums (idx INTEGER PRIMARY KEY, val INTEGER NOT NULL);
INSERT INTO nums (idx, val) VALUES (0, 2), (1, 7), (2, 11), (3, 15);

-- TODO: Write a SELECT query returning pairs (i, j) whose values sum to 9
`,
  cpp: `#include <iostream>
#include <vector>
using namespace std;

vector<int> twoSum(const vector<int>& nums, int target) {
    // TODO: return indices {i, j} such that nums[i] + nums[j] == target
    (void)nums;
    (void)target;
    return {};
}

int main() {
    auto res = twoSum({2, 7, 11, 15}, 9);
    if (res.size() == 2) cout << "[" << res[0] << ", " << res[1] << "]\\n";
    return 0;
}
`,
  c: `#include <stdio.h>

void two_sum(const int* nums, int n, int target, int* out_i, int* out_j) {
    /* TODO: set *out_i and *out_j such that nums[i] + nums[j] == target */
    (void)nums;
    (void)n;
    (void)target;
    *out_i = -1;
    *out_j = -1;
}

int main(void) {
    int nums[] = {2, 7, 11, 15};
    int i = -1, j = -1;
    two_sum(nums, 4, 9, &i, &j);
    printf("[%d, %d]\\n", i, j);
    return 0;
}
`,
  java: `import java.util.*;

public class Main {
    public static int[] twoSum(int[] nums, int target) {
        // TODO: return indices [i, j] such that nums[i] + nums[j] == target
        return new int[]{};
    }

    public static void main(String[] args) {
        System.out.println(Arrays.toString(twoSum(new int[]{2, 7, 11, 15}, 9)));
    }
}
`,
  go: `package main

import "fmt"

func twoSum(nums []int, target int) []int {
	// TODO: return indices [i, j] such that nums[i] + nums[j] == target
	_ = nums
	_ = target
	return nil
}

func main() {
	fmt.Println(twoSum([]int{2, 7, 11, 15}, 9))
}
`
};

const binarySearchTemplates: Record<CodeLanguage, string> = {
  typescript: `function binarySearch(nums: number[], target: number): number {
  // TODO: return the index of target in sorted nums, or -1 if not found
  void nums;
  void target;
  return -1;
}

console.log(binarySearch([-1, 0, 3, 5, 9, 12], 9));
`,
  javascript: `function binarySearch(nums, target) {
  // TODO: return the index of target in sorted nums, or -1 if not found
  return -1;
}

console.log(binarySearch([-1, 0, 3, 5, 9, 12], 9));
`,
  python: `from typing import List


def binary_search(nums: List[int], target: int) -> int:
    # TODO: return the index of target in sorted nums, or -1 if not found
    return -1


if __name__ == "__main__":
    print(binary_search([-1, 0, 3, 5, 9, 12], 9))
`,
  sql: `-- Sorted lookup table example in SQLite
CREATE TABLE sorted_items (pos INTEGER PRIMARY KEY, val INTEGER NOT NULL);
INSERT INTO sorted_items (pos, val) VALUES (0, -1), (1, 0), (2, 3), (3, 5), (4, 9), (5, 12);

-- TODO: Write your SELECT query below
`,
  cpp: `#include <iostream>
#include <vector>
using namespace std;

int binarySearch(const vector<int>& nums, int target) {
    // TODO: return the index of target in sorted nums, or -1 if not found
    (void)nums;
    (void)target;
    return -1;
}

int main() {
    cout << binarySearch({-1, 0, 3, 5, 9, 12}, 9) << "\\n";
    return 0;
}
`,
  c: `#include <stdio.h>

int binary_search(const int* nums, int n, int target) {
    /* TODO: return the index of target in sorted nums, or -1 if not found */
    (void)nums;
    (void)n;
    (void)target;
    return -1;
}

int main(void) {
    int nums[] = {-1, 0, 3, 5, 9, 12};
    printf("%d\\n", binary_search(nums, 6, 9));
    return 0;
}
`,
  java: `public class Main {
    public static int binarySearch(int[] nums, int target) {
        // TODO: return the index of target in sorted nums, or -1 if not found
        return -1;
    }

    public static void main(String[] args) {
        System.out.println(binarySearch(new int[]{-1, 0, 3, 5, 9, 12}, 9));
    }
}
`,
  go: `package main

import "fmt"

func binarySearch(nums []int, target int) int {
	// TODO: return the index of target in sorted nums, or -1 if not found
	_ = nums
	_ = target
	return -1
}

func main() {
	fmt.Println(binarySearch([]int{-1, 0, 3, 5, 9, 12}, 9))
}
`
};

const sqlQuestionTemplates = (title: string): string => {
  const lower = title.toLowerCase();
  if (lower.includes("recursive") || lower.includes("hierarchy") || lower.includes("cte")) {
    return `-- ${title}
CREATE TABLE employees (
  employee_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  manager_id INTEGER NULL
);

INSERT INTO employees (employee_id, name, manager_id) VALUES
  (1, 'CEO Maya', NULL),
  (2, 'VP Jordan', 1),
  (3, 'Lead Sam', 2),
  (4, 'Eng Priya', 3);

-- TODO: Write a recursive CTE query to traverse the employee hierarchy
`;
  }

  if (lower.includes("window") || lower.includes("transactions") || lower.includes("rolling")) {
    return `-- ${title}
CREATE TABLE transactions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  transaction_date TEXT NOT NULL,
  amount REAL NOT NULL
);

INSERT INTO transactions (user_id, transaction_date, amount) VALUES
  (1, '2026-01-02', 120.0),
  (1, '2026-01-18', 240.0),
  (1, '2026-02-10', 85.0),
  (2, '2026-01-05', 45.0);

-- TODO: Write your SQL query below
`;
  }

  if (lower.includes("pagination") || lower.includes("keyset")) {
    return `-- ${title}
CREATE TABLE feed_events (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL,
  title TEXT NOT NULL
);

INSERT INTO feed_events (id, created_at, title) VALUES
  (101, '2026-02-10T10:00:00Z', 'Deploy v1'),
  (102, '2026-02-10T10:01:00Z', 'Index rebuilt'),
  (103, '2026-02-10T10:02:00Z', 'Canary green'),
  (104, '2026-02-10T10:03:00Z', 'Traffic 100%');

-- TODO: Write a keyset pagination query below
`;
  }

  return `-- ${title}
CREATE TABLE records (
  id INTEGER PRIMARY KEY,
  tenant_id INTEGER NOT NULL,
  category TEXT NOT NULL,
  metric_value INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

INSERT INTO records (tenant_id, category, metric_value, created_at) VALUES
  (1, 'api', 94, '2026-02-01'),
  (1, 'db', 88, '2026-02-02'),
  (2, 'api', 97, '2026-02-02');

-- TODO: Write your SQL query below
`;
};

const generalTemplates = (language: CodeLanguage, title: string): string => {
  const label = title || "Interview Problem";
  switch (language) {
    case "typescript":
      return `// Problem: ${label}
function solve(input: string): string {
  const trimmed = input.trim();
  // Write your solution here
  return trimmed;
}

const sampleInput = "sample";
console.log("Result:", solve(sampleInput));
`;
    case "javascript":
      return `// Problem: ${label}
function solve(input) {
  const trimmed = String(input).trim();
  // Write your solution here
  return trimmed;
}

const sampleInput = "sample";
console.log("Result:", solve(sampleInput));
`;
    case "python":
      return `# Problem: ${label}
def solve(raw_input: str) -> str:
    # Write your solution here
    return raw_input.strip()


if __name__ == "__main__":
    sample_input = "sample"
    print("Result:", solve(sample_input))
`;
    case "sql":
      return sqlQuestionTemplates(label);
    case "cpp":
      return `// Problem: ${label}
#include <iostream>
#include <string>
using namespace std;

string solve(const string& input) {
    // Write your solution here
    return input;
}

int main() {
    cout << "Result: " << solve("sample") << "\\n";
    return 0;
}
`;
    case "c":
      return `/* Problem: ${label} */
#include <stdio.h>

void solve(const char* input) {
    /* Write your solution here */
    printf("Result: %s\\n", input);
}

int main(void) {
    solve("sample");
    return 0;
}
`;
    case "java":
      return `// Problem: ${label}
public class Main {
    public static String solve(String input) {
        // Write your solution here
        return input.trim();
    }

    public static void main(String[] args) {
        System.out.println("Result: " + solve("sample"));
    }
}
`;
    case "go":
      return `// Problem: ${label}
package main

import (
	"fmt"
	"strings"
)

func solve(input string) string {
	// Write your solution here
	return strings.TrimSpace(input)
}

func main() {
	fmt.Println("Result:", solve("sample"))
}
`;
  }
};

export const getStarterTemplate = (language: CodeLanguage, question?: QuestionContext): string => {
  const title = question?.title?.trim() ?? "";
  const lower = title.toLowerCase();

  if (language === "sql") {
    return sqlQuestionTemplates(title || "SQL Sandbox Query");
  }
  if (lower.includes("two sum")) {
    return twoSumTemplates[language];
  }
  if (lower.includes("binary search")) {
    return binarySearchTemplates[language];
  }
  return generalTemplates(language, title);
};

const ALL_LANGUAGES: CodeLanguage[] = ["typescript", "javascript", "python", "sql", "cpp", "c", "java", "go"];

export const isStarterTemplate = (code: string, question?: QuestionContext): boolean => {
  const normalized = code.trim();
  if (!normalized) return true;
  return ALL_LANGUAGES.some((lang) => getStarterTemplate(lang, question).trim() === normalized);
};
