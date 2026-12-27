import math
from dataclasses import dataclass

from environment_kit import Kit
from stonework import slate_roof

Point = tuple[float, float]
Position = tuple[float, float, float]


@dataclass(frozen=True)
class Facade:
    kit: Kit
    distance: float
    turn: int

    def point(self, x: float, z: float, depth: float) -> Position:
        angle = self.turn * math.pi / 2
        d = self.distance + depth
        return x*math.cos(angle) + d*math.sin(angle), x*math.sin(angle) - d*math.cos(angle), z

    def panel(self, name: str, outline: list[Point], depth: float, thickness: float) -> None:
        mesh = self.kit.mesh(name)
        front = [mesh.verts.new(self.point(x, z, depth)) for x, z in outline]
        mesh.faces.new(front)
        if thickness > 0:
            back = [mesh.verts.new(self.point(x, z, depth-thickness)) for x, z in outline]
            mesh.faces.new(back[::-1])
            for i in range(len(front)):
                mesh.faces.new((front[i], front[i-1], back[i-1], back[i]))

    def strip(self, name: str, a: Point, b: Point, width: float, depth: float, thickness: float = 0) -> None:
        x, z = a
        u, v = b
        k = width / (2*math.hypot(u-x, v-z))
        dx, dz = k*(v-z), k*(x-u)
        self.panel(name, [(x+dx,z+dz), (u+dx,v+dz), (u-dx,v-dz), (x-dx,z-dz)], depth, thickness)

    def block(self, name: str, x: float, z: float, depth: float, width: float, thickness: float, height: float) -> None:
        self.kit.box(name, *self.point(x,z,depth), width, thickness, height, self.turn*math.pi/2)


def lancet(wall: Facade, name: str, x: float, sill: float, spring: float, rise: float, radius: float, depth: float) -> None:
    points: list[Point] = [(x-radius,sill), (x+radius,sill)]
    for index in range(-5, 6):
        t = 1-abs(index)/5
        side = 1 if index < 0 else -1
        points.append((x + side*radius*(1-t*t), spring + rise*t))
    wall.panel(name, points, depth, 0.04)


def surround(wall: Facade, x: float, sill: float, spring: float, rise: float, r: float, width: float) -> None:
    for side in (-1, 1):
        wall.block("stone", x+side*(r+width/2), sill, 0.05, width, 0.15, spring-sill)
        wall.block("stone", x+side*(r+width/2), spring-0.07, 0.07, width+0.08, 0.19, 0.09)
        for i in range(5):
            a, b = i / 5, (i+0.94) / 5
            shape = [(x+side*radius*(1-t*t), spring+h*t)
                     for radius, h, t in ((r,rise,a), (r+width,rise+width,a), (r+width,rise+width,b), (r,rise,b))]
            wall.panel("stone", shape[::side], 0.135 + wall.kit.spread(0.012), 0.15)
    top = spring+rise
    wall.panel("stone", [(x-0.065, top-0.09), (x+0.065, top-0.09), (x+0.115, top+width+0.04), (x-0.115, top+width+0.04)], 0.164, 0.16)


def window(wall: Facade, x: float, sill: float, spring: float, r: float, dormer: bool = False) -> None:
    rise = r*0.99
    lancet(wall, "iron", x, sill-0.04, spring, rise+0.05, r+0.03, 0.02)
    if not dormer:
        surround(wall, x, sill, spring, rise, r, 0.145)
    wall.block("wood" if dormer else "stone", x, sill-0.105, 0.09, 2*r+(0.19 if dormer else 0.41), 0.23, 0.11)
    for side in (-1,1):
        mid = x + side*r/2
        half = r/2 - 0.039
        lancet(wall, "amber", mid, sill, spring-0.04, rise*0.72, half, 0.03)
        wall.strip("iron", (mid,sill), (mid,spring-0.04+rise*0.72), 0.029, 0.049)
        panes = 2 if dormer else 3
        pitch = (spring-sill)/panes
        for index in range(panes):
            base = sill + pitch*index
            for edge in (-1,1):
                tip = (mid+edge*half,base+pitch/2)
                wall.strip("iron", (mid,base), tip, 0.021, 0.056)
                wall.strip("iron", tip, (mid,base+pitch), 0.021, 0.056)
        wall.strip("iron", (mid-half,spring-0.04), (mid+half,spring-0.04), 0.046, 0.074, 0.04)
    wall.strip("iron", (x,sill), (x,spring+rise*0.34), 0.07, 0.085, 0.063)
    wall.panel("amber", [(x,spring+rise*0.26), (x+0.115,spring+rise*0.54), (x,spring+rise*0.86), (x-0.115,spring+rise*0.54)], 0.04, 0)


def entry(wall: Facade, x: float, spring: float) -> None:
    r = 0.66
    surround(wall, x, 0.22, spring, 0.65, r, 0.19)
    lancet(wall, "wood", x, 0.2, spring, 0.66, r, 0.092)
    for index in range(-3, 4):
        u = index*r/4
        wall.strip("iron", (x+u,0.25), (x+u,spring+0.65*math.sqrt(1-abs(u)/r)), 0.021, 0.104)
    for side in (-1, 1):
        for z in (0.48, spring-0.18):
            wall.strip("iron", (x+side*r,z), (x+side*0.16,z), 0.078, 0.126, 0.042)
            wall.strip("iron", (x+side*0.59,z), (x+side*0.33,z+0.18), 0.046, 0.121, 0.039)
        wall.kit.rod("iron", wall.point(x+side*0.095,1.1,0.07), wall.point(x+side*0.095,1.1,0.185), 0.06)
    step = 0.75 if x < 0 else 0.8
    wall.block("stone", x, 0, step/2, 1.4, step, 0.14)
    wall.block("stone", x, 0.14, 0.31, 1.36, 0.57, 0.14)


def rose(wall: Facade, z: float, radius: float) -> None:
    for name, depth, r in (("stone",0.129,radius+0.13), ("iron",0.151,radius+0.044), ("amber",0.158,radius)):
        wall.kit.rod(name, wall.point(0,z,-0.015), wall.point(0,z,depth), r, 16)
    for i in range(8):
        a = math.pi*i/4
        wall.strip("iron", (0,z), (radius*math.cos(a), z+radius*math.sin(a)), 0.054, 0.204, 0.05)
    wall.kit.rod("iron", wall.point(0,z,0.15), wall.point(0,z,0.224), radius*0.45, 8)
    wall.kit.rod("amber", wall.point(0,z,0.2), wall.point(0,z,0.23), radius*0.29, 8)


def gable(wall: Facade, hd: float, height: float, rise: float) -> None:
    wall.panel("plaster", [(-hd,height-0.03), (hd,height-0.03), (0,height+rise-0.085)], 0, wall.distance)
    wall.block("wood", 0, height-0.1, 0.025, hd*2+0.38, 0.19, 0.2)
    for side in (-1,1):
        wall.strip("wood", (side*0.89,height), (side*0.89,height+rise*0.66), 0.15, 0.11, 0.16)
        wall.strip("wood", (side*0.9,height), (side*1.82,height+rise*0.31), 0.17, 0.11, 0.16)
        wall.strip("wood", (side*hd,height), (0,height+rise-0.055), 0.15, 0.102, 0.16)
    wall.strip("wood", (0,height+rise*0.51), (0,height+rise-0.07), 0.2, 0.113, 0.15)
    rose(wall, height+rise*0.323, rise*0.181)


def dormer(wall: Facade, x: float, z: float, width: float, height: float, length: float) -> None:
    r = width/2
    peak = z+height+r
    wall.panel("plaster", [(x-r,z), (x+r,z), (x+r,z+height), (x,peak), (x-r,z+height)], 0, length)
    window(wall, x, z+0.37, z+height-0.14, r-0.18, True)
    for side in (-1,1):
        wall.strip("wood", (x+side*r,z), (x+side*r,z+height), 0.14, 0.085, 0.14)
        wall.strip("wood", (x+side*(r+0.135),z+height-0.135), (x,peak), 0.13, 0.217, 0.12)
        wall.panel("roof", [(x,peak-0.055), (x+side*(r+0.14),z+height-0.195), (x+side*(r+0.14),z+height-0.049), (x,peak+0.091)][::side], 0.214, length+0.22)
        for i in range(5):
            u = (r+0.14)*i/5
            v = (r+0.14)*(i+1)/5
            wall.panel("roof", [(x+side*u,peak+0.09-u), (x+side*v,peak+0.09-v), (x+side*v,peak+0.153-v), (x+side*u,peak+0.108-u)][::side], 0.229, length+0.22)
    wall.kit.rod("iron", wall.point(x,peak+0.1,0.24), wall.point(x,peak+0.1,-length), 0.089, 8)
    wall.kit.rod("iron", wall.point(x,peak,0.18), wall.point(x,peak+0.43,0.18), 0.074, top=0.01)


def flues(kit: Kit, x: float, y: float, ridge: float, count: int) -> None:
    width = 0.39*count + 0.16
    kit.box("stone", x, y, ridge-1.98, width, 0.66, 2.03)
    for z, extra, height in ((-0.47,0.07,0.086), (-0.1,0.12,0.09), (0.025,0.19,0.16)):
        kit.box("stone", x, y, ridge+z, width+extra, 0.66+extra, height)
    for i in range(count):
        u = x + 0.39*(i-(count-1)/2)
        height = 0.64 - i*0.115
        kit.cylinder("iron", u,y,ridge+0.15, 0.163, height, 10, top=0.119)
        kit.cylinder("iron", u,y,ridge+height+0.13, 0.175, 0.13, 10)
        kit.cylinder("iron", u,y,ridge+0.23, 0.182, 0.075, 10)


def house(kit: Kit, hw: float, hd: float, height: float, rise: float, tall: bool) -> None:
    kit.box("stone", 0,0,0, 2*hw+0.13, 2*hd+0.13, 0.55)
    kit.box("plaster", 0,0,0.53, 2*hw, 2*hd, height-0.53)
    kit.box("wood", 0,0,0.49, 2*hw+0.17, 2*hd+0.17, 0.15)
    for side in (-1,1):
        for end in (-1,1):
            kit.box("wood", end*hw, side*hd, 0.48, 0.21, 0.21, height-0.45)
    for turn in (0,1,2,-1):
        end_wall = turn in (-1,1)
        width, distance = (hd,hw) if end_wall else (hw,hd)
        wall = Facade(kit,distance,turn)
        if end_wall:
            gable(wall,hd,height,rise)
        else:
            wall.block("wood", 0,height-0.28,0, 2*width+0.26,0.26,0.25)
        if turn == 0:
            entry(wall,-0.9 if tall else 0, height-1.2)
        for side in (-1,1):
            center = side*((1.04 if tall else 1.18) if end_wall else (1.03 if tall else 2.0))
            if turn != 0 or (tall and side > 0) or not tall:
                window(wall, center, 0.93 if tall else 0.8, 2.42 if tall else 1.96, 0.619 if tall else 0.57)
            brace = width-0.15
            wall.strip("wood", (side*brace,height-0.87), (side*(brace-0.65),height-0.19), 0.151, 0.086, 0.132)
        posts = (-1,1) if not end_wall and not tall else (0,)
        for x in posts:
            wall.block("wood", x,0.6,0,0.155,0.19,height-0.65)
    slate_roof(kit,hw,hd,height,rise)
    for turn in (0,2):
        roof = Facade(kit,hd+0.18,turn)
        centers = (0,) if tall else ((-1.59,1.59) if turn == 0 else (0.85,))
        for x in centers:
            dormer(roof,x,height+0.09,1.76 if tall else 1.4,1.44 if tall else 1.12,2.28)
        start = roof.point(-hw-0.33,height-0.085,0.31)
        end = roof.point(hw+0.33,height-0.085,0.31)
        kit.rod("iron", start, end, 0.096, 10)
        u = hw-0.28
        kit.rod("iron", roof.point(u,height-0.08,0.31), roof.point(u,height-0.46,-0.078), 0.079, 8)
        kit.rod("iron", roof.point(u,0.04,-0.078), roof.point(u,height-0.46,-0.078), 0.078, 8)
        for z in (0.28,1.72,height-0.62):
            kit.cylinder("iron", *roof.point(u,z,-0.078), 0.098, 0.079, 8)
    flues(kit,1.33 if tall else 2.04,0.94,height+rise,2 if tall else 3)
    for side in (-1,1):
        x = side*(hw+0.32)
        kit.cylinder("iron", x,0,height+rise, 0.11,0.69, 8,top=0.012)
        kit.cylinder("iron", x,0,height+rise+0.29,0.134,0.082, 8)


def house_a(kit: Kit) -> None:
    house(kit,3.1,2.5,3.1,2.7,False)


def house_b(kit: Kit) -> None:
    house(kit,2.3,2.2,3.9,3.0,True)
