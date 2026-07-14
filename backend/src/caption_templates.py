"""
Caption template definitions for animated subtitles.
Each template defines styling and animation properties for different caption styles.

Newer styling fields (all optional, read with .get() in the renderer so older
templates keep working):
  - word_pop:           scale the active karaoke word up with a spring (bool)
  - emoji:              inject contextual emojis next to keywords (bool)
  - emphasis_color:     colour for emphasised power/keyword words (hex or None)
  - word_box:           draw a filled "pill" behind the active word (bool)
  - word_box_color:     colour of that pill (hex, supports 8-digit alpha)
  - uppercase:          force caption text to uppercase (bool)
  - max_words_per_line: words shown per caption line (int)
  - glow:               soft neon glow on the text outline (bool)
"""

from typing import Dict, Any, Literal

AnimationType = Literal["none", "karaoke", "pop", "fade", "bounce"]

CAPTION_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "default": {
        "name": "Pop Dinámico",
        "description": "Las palabras aparecen una por una con spring pop y variación de tamaño",
        "font_family": "THEBOLDFONT",
        "font_size": 38,
        "font_color": "#FFFFFF",
        "highlight_color": "#FFE000",
        "animation": "pop",
        "word_pop": True,
        "uppercase": True,
        "shadow": True,
        "stroke_color": "#000000",
        "stroke_width": 3,
        "max_words_per_line": 3,
        "position_y": 0.74,
    },
    "karaoke_resaltado_progresivo": {
        "name": "Modo Karaoke",
        "description": "Oración en pantalla con resaltado progresivo de palabras",
        "font_family": "Montserrat-Bold",
        "font_size": 34,
        "font_color": "#FFFFFF",
        "highlight_color": "#FFE000",
        "animation": "karaoke",
        "uppercase": True,
        "shadow": True,
        "stroke_color": "#000000",
        "stroke_width": 3,
        "max_words_per_line": 4,
        "position_y": 0.80,
    },
    "rebote_elastico_palabra": {
        "name": "Rebote Elástico",
        "description": "Una palabra a la vez rebotando desde abajo con inercia",
        "font_family": "THEBOLDFONT",
        "font_size": 42,
        "font_color": "#FFFFFF",
        "highlight_color": "#FF2D2D",
        "animation": "bounce",
        "uppercase": True,
        "shadow": True,
        "stroke_color": "#000000",
        "stroke_width": 4,
        "max_words_per_line": 1,
        "position_y": 0.70,
    },
    "temblor_enfatico": {
        "name": "Temblor / Shake",
        "description": "La palabra o frase vibra violentamente para dar énfasis",
        "font_family": "THEBOLDFONT",
        "font_size": 46,
        "font_color": "#FF2D2D",
        "highlight_color": "#FFFF00",
        "animation": "shake",
        "uppercase": True,
        "shadow": True,
        "stroke_color": "#000000",
        "stroke_width": 4,
        "max_words_per_line": 3,
        "position_y": 0.72,
    },
    "revelacion_deslizamiento_fade": {
        "name": "Slide & Fade",
        "description": "Las palabras se deslizan hacia arriba suavemente con fade in",
        "font_family": "TikTokSans-Regular",
        "font_size": 30,
        "font_color": "#FFFFFF",
        "highlight_color": "#FFE000",
        "animation": "slide_fade",
        "uppercase": False,
        "shadow": False,
        "background": True,
        "background_color": "#00000080",
        "max_words_per_line": 5,
        "position_y": 0.82,
    },
    "maquina_escribir_color": {
        "name": "Máquina de Escribir",
        "description": "Letras que aparecen rápido con un resaltador detrás de la palabra activa",
        "font_family": "TikTokSans-Regular",
        "font_size": 32,
        "font_color": "#FFFFFF",
        "highlight_color": "#FFFFFF",
        "animation": "typewriter",
        "word_box": True,
        "word_box_color": "#00BF49",
        "uppercase": False,
        "shadow": True,
        "stroke_color": "#000000",
        "stroke_width": 2,
        "max_words_per_line": 4,
        "position_y": 0.78,
    },
}


# Defaults for any styling key a template might omit, so the renderer can rely
# on get_template(...).get(key, ...) without scattering fallbacks everywhere.
TEMPLATE_DEFAULTS: Dict[str, Any] = {
    "highlight_color": "#FFE000",
    "emphasis_color": None,
    "stroke_color": "#000000",
    "stroke_width": 3,
    "background": False,
    "background_color": None,
    "word_box": False,
    "word_box_color": None,
    "animation": "karaoke",
    "word_pop": True,
    "emoji": True,
    "uppercase": False,
    "shadow": True,
    "glow": False,
    "max_words_per_line": 4,
    "position_y": 0.80,
}


def get_template(template_name: str) -> Dict[str, Any]:
    """Get a caption template by name, returns default if not found."""
    template = CAPTION_TEMPLATES.get(template_name, CAPTION_TEMPLATES["default"])
    merged = dict(TEMPLATE_DEFAULTS)
    merged.update(template)
    return merged


def get_all_templates() -> Dict[str, Dict[str, Any]]:
    """Get all available caption templates."""
    return CAPTION_TEMPLATES


def get_template_names() -> list:
    """Get list of all template names."""
    return list(CAPTION_TEMPLATES.keys())


def get_template_info() -> list:
    """Get list of template info for API response."""
    return [
        {
            "id": name,
            "name": template["name"],
            "description": template["description"],
            "animation": template["animation"],
            "font_family": template["font_family"],
            "font_size": template["font_size"],
            "font_color": template["font_color"],
            "highlight_color": template["highlight_color"],
        }
        for name, template in CAPTION_TEMPLATES.items()
    ]
