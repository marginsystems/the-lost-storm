import math

from bmesh.types import BMFace, BMVert
from mathutils import Vector, noise

import environment_kit
from environment_kit import SHEET_THICKNESS, Kit

environment_kit.PALETTE["cloth_trim"] = ((0.55, 0.5, 0.4), 0.0, 0.95, False)

CLOTH: str = "cloth"
TRIM: str = "cloth_trim"
FRONT: float = -1.0
ROD_HEIGHT: float = 3.5
ROD_RADIUS: float = 0.03
FALL: float = 2.62
TAIL: float = 0.17
FOLD_DEPTH: float = 0.062
FOLDS_PER_METRE: float = 2.3
SWAY: float = 0.7
GATHER: float = 0.07
CREASE: float = 0.035
CREASE_SCALE: float = 2.1
FRAY: float = 0.018
BACK_STEP: int = 2
COLUMN: float = 0.052
ROWS: int = 32
BORDER_FROM: int = 1
BORDER_TO: int = 2
GLASS_TOP: int = 7
GLASS_HALF: int = 5

Place = tuple[float, float]


class Drape:
    def __init__(self, kit: Kit, half: float) -> None:
        self.kit: Kit = kit
        self.half: float = half
        self.columns: int = max(12, round(half * 2.0 / COLUMN / 2.0) * 2)
        self.phase: float = kit.rng.random() * math.tau
        self.drift: Vector = Vector((kit.rng.random() * 40.0, kit.rng.random() * 40.0, kit.rng.random() * 40.0))
        self.fray: list[float] = [kit.rng.random() * FRAY for _ in range(self.columns + 1)]

    def at(self, column: int, row: int, behind: float) -> Vector:
        s: float = column / self.columns * 2.0 - 1.0
        t: float = row / ROWS
        fall: float = FALL * (1.0 - TAIL * (1.0 - abs(s))) - self.fray[column]
        x: float = self.half * s * (1.0 - GATHER * t)
        turn: float = s * self.half * FOLDS_PER_METRE * math.tau + self.phase + SWAY * math.sin(2.3 * t + self.phase)
        fold: float = FOLD_DEPTH * (0.22 + 0.78 * t) * math.sin(turn)
        crease: float = CREASE * t * noise.noise(Vector((x, 0.0, fall * t)) * CREASE_SCALE + self.drift)
        over: float = ROD_RADIUS + 0.012 if row == 0 else 0.0
        out: float = 0.0 if row == 0 else ROD_RADIUS + 0.014 + fold + crease + FOLD_DEPTH * 0.3
        return Vector((x, FRONT * (0.6 + out - behind), ROD_HEIGHT + over - fall * t))

    def inlaid(self, column: int, row: int) -> str:
        middle: int = self.columns // 2
        edge: int = min(column, self.columns - 1 - column)
        if BORDER_FROM <= edge <= BORDER_TO and row >= 1:
            return "whole"
        if edge > BORDER_TO and ROWS - 1 - BORDER_TO <= row <= ROWS - 1 - BORDER_FROM:
            return "whole"
        aside: int = middle - 1 - column if column < middle else column - middle
        if row in (GLASS_TOP - 1, GLASS_TOP + GLASS_HALF * 2) and aside <= GLASS_HALF:
            return "whole"
        depth: int = row - GLASS_TOP
        if depth < 0 or depth >= GLASS_HALF * 2:
            return "plain"
        reach: int = GLASS_HALF - 1 - depth if depth < GLASS_HALF else depth - GLASS_HALF
        if aside < reach:
            return "whole"
        if aside > reach:
            return "plain"
        return "cut"

    def weave(self) -> None:
        middle: int = self.columns // 2
        fronts: dict[tuple[str, int, int], BMVert] = {}

        def vert(name: str, column: int, row: int) -> BMVert:
            key: tuple[str, int, int] = (name, column, row)
            found: BMVert | None = fronts.get(key)
            if found is None:
                found = self.kit.mesh(name).verts.new(self.at(column, row, 0.0))
                fronts[key] = found
            return found

        def patch(name: str, corners: tuple[tuple[int, int], ...]) -> None:
            face: BMFace = self.kit.mesh(name).faces.new([vert(name, column, row) for column, row in corners])
            face.smooth = True

        for row in range(ROWS):
            for column in range(self.columns):
                a, b, c, d = (column, row), (column, row + 1), (column + 1, row + 1), (column + 1, row)
                kind: str = self.inlaid(column, row)
                if kind != "cut":
                    patch(TRIM if kind == "whole" else CLOTH, (a, b, c, d))
                    continue
                left: bool = column < middle
                top: bool = row - GLASS_TOP < GLASS_HALF
                if top:
                    inside, outside = ((a, c, d), (a, b, c)) if left else ((a, b, d), (b, c, d))
                else:
                    inside, outside = ((b, c, d), (a, b, d)) if left else ((a, b, c), (a, c, d))
                patch(TRIM, inside)
                patch(CLOTH, outside)

    def line(self) -> None:
        target = self.kit.mesh(CLOTH)
        grid: list[list[BMVert]] = [[target.verts.new(self.at(column, row, SHEET_THICKNESS * 1.6)) for column in range(0, self.columns + 1, BACK_STEP)] for row in range(0, ROWS + 1, BACK_STEP)]
        for upper, lower in zip(grid, grid[1:]):
            for index in range(len(upper) - 1):
                face: BMFace = target.faces.new((upper[index], upper[index + 1], lower[index + 1], lower[index]))
                face.smooth = True


def hanging_banner(kit: Kit, half: float) -> None:
    y: float = FRONT * 0.6
    end: float = half + 0.14
    kit.rod("iron", (-end, y, ROD_HEIGHT), (end, y, ROD_HEIGHT), ROD_RADIUS)
    for side in (-1.0, 1.0):
        kit.rod("iron", (side * (half + 0.06), FRONT * 0.44, ROD_HEIGHT), (side * (half + 0.06), y, ROD_HEIGHT), 0.024)
        kit.blob("iron", side * end, y, ROD_HEIGHT - 0.055, 0.055, 0.055, 0.055, 0.0, detail=1)
    cloth: Drape = Drape(kit, half)
    cloth.weave()
    cloth.line()
