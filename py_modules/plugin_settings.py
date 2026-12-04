"""The plugin's own settings: one JSON file, which stays across updates of the plugin. Free of Decky imports."""

import json
import os


def load(path: str) -> dict:
    """The settings saved: none when the file is missing or does not hold a JSON object."""
    try:
        with open(path) as f:
            data = json.load(f)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def save(path: str, settings: dict) -> None:
    """Replaces the file in one step: one cut short while written would lose every setting."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp"
    with open(tmp, "w") as f:
        json.dump(settings, f, indent=2)
    os.replace(tmp, path)
