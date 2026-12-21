"""Fail if any Python function is longer than the limit (default 100 lines).

Usage: python scripts/check_function_length.py [--max N] PATH [PATH ...]
"""

import argparse
import ast
import sys
from pathlib import Path


def long_functions(path: Path, limit: int) -> list[str]:
    tree = ast.parse(path.read_text(), filename=str(path))
    found = []
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
            length = (node.end_lineno or node.lineno) - node.lineno + 1
            if length > limit:
                found.append(f"{path}:{node.lineno} {node.name} is {length} lines (max {limit})")
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--max", type=int, default=100)
    parser.add_argument("paths", nargs="+")
    args = parser.parse_args(argv)
    problems: list[str] = []
    for root in args.paths:
        for file in sorted(Path(root).rglob("*.py")):
            problems.extend(long_functions(file, args.max))
    print("\n".join(problems) or "function length OK")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
