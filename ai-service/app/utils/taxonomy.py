from typing import Dict, List

FIELD_TOPICS: Dict[str, List[str]] = {
    "Web Development": [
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
    "Data Structures and Algorithms (DSA)": [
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
    "Java Developer": [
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
    "Machine Learning Engineer": [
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
}

DIFFICULTY_GUIDANCE: Dict[str, str] = {
    "Entry Level": (
        "Focus on fundamental concepts, core definitions, basic programming exercises, "
        "and straightforward problem-solving suitable for freshers and entry-level candidates."
    ),
    "Mid Level": (
        "Focus on intermediate technical concepts, practical production applications, "
        "debugging/scenario-based questions, and moderate algorithmic or architectural problems."
    ),
    "High Level": (
        "Focus on advanced internal mechanics, complex optimization techniques, edge-case heavy "
        "coding problems, concurrency/scaling trade-offs, and system design where relevant."
    ),
}
