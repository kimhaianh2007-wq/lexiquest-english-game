"""Aggregates all 5 initial lessons (500 questions + theory + teacher answer keys)."""

from seed_lesson_01 import get_lesson_01
from seed_lesson_02 import get_lesson_02
from seed_lesson_03 import get_lesson_03
from seed_lesson_04 import get_lesson_04
from seed_lesson_05 import get_lesson_05


def get_initial_lessons():
    return [
        get_lesson_01(),
        get_lesson_02(),
        get_lesson_03(),
        get_lesson_04(),
        get_lesson_05(),
    ]
