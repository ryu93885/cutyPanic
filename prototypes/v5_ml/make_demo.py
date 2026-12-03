"""Build demo.html (the browser prototype) from demo_template.html and the learned weights.

    python make_demo.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    policies = {}
    for name in ("plain", "shaped"):
        path = os.path.join(HERE, "results", f"enemy_policy_{name}.json")
        with open(path, encoding="utf-8") as f:
            w = json.load(f)
        policies[name] = {k: w[k] for k in ("W1", "b1", "W2", "b2")}
    with open(os.path.join(HERE, "demo_template.html"), encoding="utf-8") as f:
        html = f.read()
    marker = "/*POLICIES*/{}"
    assert html.count(marker) == 1
    html = html.replace(marker, json.dumps(policies, separators=(",", ":")))
    with open(os.path.join(HERE, "demo.html"), "w", encoding="utf-8") as f:
        f.write(html)
    print("wrote demo.html", len(html), "bytes")


if __name__ == "__main__":
    main()
