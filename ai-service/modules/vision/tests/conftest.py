import sys
from pathlib import Path

# Make `vision_core` importable when pytest runs from any directory.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
