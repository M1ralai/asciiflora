"""Font lookup by role, so pieces render on macOS, Windows and Linux without bundled fonts."""
from __future__ import annotations

import os
from functools import lru_cache

from PIL import ImageFont

_MAC, _SUP = "/System/Library/Fonts/", "/System/Library/Fonts/Supplemental/"
_WIN, _LIN = "C:/Windows/Fonts/", "/usr/share/fonts/truetype/"
ROLES = {
    "mono": [(_MAC + "Menlo.ttc", 0), (_WIN + "consola.ttf", 0), (_LIN + "dejavu/DejaVuSansMono.ttf", 0),
             (_LIN + "liberation/LiberationMono-Regular.ttf", 0)],
    "mono-bold": [(_MAC + "Menlo.ttc", 1), (_WIN + "consolab.ttf", 0), (_LIN + "dejavu/DejaVuSansMono-Bold.ttf", 0),
                  (_LIN + "liberation/LiberationMono-Bold.ttf", 0)],
    "serif": [(_MAC + "NewYork.ttf", 0), (_SUP + "Georgia.ttf", 0), (_WIN + "georgia.ttf", 0),
              (_LIN + "dejavu/DejaVuSerif.ttf", 0), (_LIN + "liberation/LiberationSerif-Regular.ttf", 0)],
    "italic": [(_MAC + "NewYorkItalic.ttf", 0), (_SUP + "Georgia Italic.ttf", 0), (_WIN + "georgiai.ttf", 0),
               (_LIN + "liberation/LiberationSerif-Italic.ttf", 0), (_LIN + "dejavu/DejaVuSerif.ttf", 0)],
    "sans": [(_MAC + "HelveticaNeue.ttc", 0), (_WIN + "segoeui.ttf", 0), (_LIN + "dejavu/DejaVuSans.ttf", 0),
             (_LIN + "liberation/LiberationSans-Regular.ttf", 0)],
}


@lru_cache(maxsize=256)
def font(role, size):
    """role: a name in ROLES, or a path to a .ttf/.otf file."""
    if role not in ROLES:
        if os.path.exists(role):
            return ImageFont.truetype(role, size)
        raise ValueError(f"unknown font {role!r}: use one of {', '.join(ROLES)} or a path to a font file")
    for path, index in ROLES[role]:
        if os.path.exists(path):
            return ImageFont.truetype(path, size, index=index)
    return ImageFont.load_default(size)
