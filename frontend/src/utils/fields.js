export const TECHNICAL_FIELDS = [
  {
    id: "Web Development",
    name: "Web Development",
    shortDesc: "Frontend, backend, REST APIs, databases & security",
    topics: [
      "HTML",
      "CSS",
      "JavaScript",
      "React.js",
      "Node.js",
      "REST APIs",
      "Databases",
      "Web security",
      "Frontend development",
      "Backend development",
    ],
  },
  {
    id: "Data Structures and Algorithms (DSA)",
    name: "Data Structures and Algorithms (DSA)",
    shortDesc: "Core data structures, DP, graphs & complexity analysis",
    topics: [
      "Arrays",
      "Strings",
      "Linked lists",
      "Stacks",
      "Queues",
      "Hashing",
      "Trees",
      "Graphs",
      "Recursion",
      "Backtracking",
      "Dynamic programming",
      "Greedy algorithms",
      "Sorting and searching",
      "Time and space complexity",
    ],
  },
  {
    id: "Java Developer",
    name: "Java Developer",
    shortDesc: "Core Java, JVM, Collections, Multithreading & Spring Boot",
    topics: [
      "Core Java",
      "Object-oriented programming",
      "Collections Framework",
      "Exception handling",
      "Multithreading",
      "JVM, JDK and JRE",
      "Java Streams",
      "JDBC",
      "Spring Boot",
      "REST APIs",
      "Design patterns",
      "Database integration",
    ],
  },
  {
    id: "Machine Learning Engineer",
    name: "Machine Learning Engineer",
    shortDesc: "Statistics, supervised/unsupervised ML, deep learning & MLOps",
    topics: [
      "Python",
      "Probability and statistics",
      "Supervised learning",
      "Unsupervised learning",
      "Regression",
      "Classification",
      "Clustering",
      "Feature engineering",
      "Model evaluation",
      "Deep learning fundamentals",
      "Neural networks",
      "Overfitting and underfitting",
      "Model deployment",
    ],
  },
];

export const INTERVIEW_CATEGORIES = [
  {
    id: "Technical Interview",
    name: "Technical Interview",
    description: "Deep conceptual, architectural, debugging, and scenario questions.",
  },
  {
    id: "Coding Interview",
    name: "Coding Interview",
    description: "Live programming challenges solved in the Monaco Editor with test cases.",
  },
  {
    id: "HR and Behavioral Interview",
    name: "HR and Behavioral Interview",
    description: "Situational and behavioral prompts exploring leadership and problem-solving.",
  },
  {
    id: "Resume-Based Interview",
    name: "Resume-Based Interview",
    description: "Questions tailored directly to your uploaded resume projects and skills.",
  },
  {
    id: "Mixed Interview",
    name: "Mixed Interview",
    description: "Balanced mix of technical, coding, scenario-based, and behavioral questions.",
  },
];

export const DIFFICULTY_LEVELS = [
  {
    id: "Entry Level",
    name: "Entry Level",
    badge: "Beginner",
    description: "Fundamental concepts, basic programming, and definitions for freshers.",
  },
  {
    id: "Mid Level",
    name: "Mid Level",
    badge: "Intermediate",
    description: "Practical applications, scenario questions, and moderate coding problems.",
  },
  {
    id: "High Level",
    name: "High Level",
    badge: "Advanced",
    description: "Complex problem-solving, optimization, advanced coding, and system design.",
  },
];

export const QUESTION_COUNT_OPTIONS = [
  {
    count: 3,
    title: "3 Questions — Quick Practice",
    label: "Quick Practice",
    badge: "Fast",
    description: "Focused warm-up to sharpen core fundamentals or target a weak topic.",
  },
  {
    count: 5,
    title: "5 Questions — Standard Interview",
    label: "Standard Interview",
    badge: "Recommended",
    description: "Balanced mock session covering concepts, scenarios, and problem-solving depth.",
  },
  {
    count: 10,
    title: "10 Questions — Full Interview",
    label: "Full Interview",
    badge: "Comprehensive",
    description: "Complete simulation testing technical breadth, endurance, and multi-topic mastery.",
  },
];

export const ALLOWED_QUESTION_COUNTS = [3, 5, 10];

export function estimateInterviewMinutes(count, category) {
  const minutesPerQuestion =
    category === "Coding Interview"
      ? 8
      : category === "Mixed Interview"
        ? 5
        : category === "HR and Behavioral Interview"
          ? 3
          : 3.5;
  return Math.max(5, Math.round(Number(count) * minutesPerQuestion));
}

export const PROGRAMMING_LANGUAGES = [
  { id: "python", label: "Python", monacoId: "python" },
  { id: "javascript", label: "JavaScript", monacoId: "javascript" },
  { id: "java", label: "Java", monacoId: "java" },
  { id: "c", label: "C", monacoId: "c" },
  { id: "cpp", label: "C++", monacoId: "cpp" },
];

export const DEFAULT_STARTER_TEMPLATES = {
  python: "from typing import List, Optional, Any\n\nclass Solution:\n    def solveProblem(self, nums: List[int]) -> int:\n        # Write your code here\n        pass\n",
  javascript: "/**\n * @param {number[]} nums\n * @return {number}\n */\nfunction solveProblem(nums) {\n    // Write your code here\n\n}\n",
  java: "import java.util.*;\n\nclass Solution {\n    public int solveProblem(int[] nums) {\n        // Write your code here\n\n        return 0;\n    }\n}\n",
  c: "#include <stdio.h>\n#include <stdlib.h>\n#include <stdbool.h>\n#include <string.h>\n\nint solveProblem(int* nums, int numsSize) {\n    // Write your code here\n    return 0;\n}\n",
  cpp: "#include <bits/stdc++.h>\nusing namespace std;\n\nclass Solution {\npublic:\n    int solveProblem(vector<int>& nums) {\n        // Write your code here\n        return 0;\n    }\n};\n",
};
