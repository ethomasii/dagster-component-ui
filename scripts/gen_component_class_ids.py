"""Writes src/lib/componentClassIds.json: component class name -> component id, for the classes whose id is
not simply the snake_case of the class name (LiteLLMAgentComponent -> litellm_agent). The scaffold script
uses it to install every component a defs.yaml snippet names. Run with the templates repo's path:
    python scripts/gen_component_class_ids.py ../dagster-component-templates
"""
import glob, json, os, re, sys

root = sys.argv[1]
def snake(c: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", "_", re.sub(r"Component$", "", c)).lower()

out = {}
for f in sorted(glob.glob(os.path.join(root, "**", "component.py"), recursive=True)):
    if ".venv" in f or "site-packages" in f or not os.path.exists(os.path.join(os.path.dirname(f), "schema.json")):
        continue
    cid = os.path.basename(os.path.dirname(f))
    # Every class that subclasses Component (most end in "Component"; a few, like DataframeJoin, do not).
    for cls in re.findall(r"^class (\w+)\((?:[^)]*\b)?Component\b", open(f, encoding="utf-8", errors="ignore").read(), re.M):
        if snake(cls) != cid:
            out.setdefault(cls, cid)
json.dump(dict(sorted(out.items())), open("src/lib/componentClassIds.json", "w"), indent=0)
print(len(out), "classes")
