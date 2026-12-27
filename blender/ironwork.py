import math

from environment_kit import Kit
from townhouses import Facade, lancet, surround

Point = tuple[float, float, float]


def polar(y: float, radius: float, z: float, a: float) -> Point:
    return radius*math.cos(a), y+radius*math.sin(a), z


def cage(kit: Kit, y: float, base: float, r: float, h: float, lit: bool) -> None:
    top = base+h
    kit.cylinder("amber" if lit else "void", 0,y,base, r*0.76,h,8,top=r*0.96)
    kit.cylinder("iron", 0,y,base-h*0.16, r*0.34,h*0.15,8,top=r*0.96)
    kit.cylinder("gold", 0,y,base-h*0.069, r,h*0.067,8)
    kit.cylinder("iron", 0,y,base-h*0.024, r*0.9,h*0.091,8)
    kit.cylinder("iron", 0,y,top-h*0.093, r*1.09,h*0.1,8,top=r*1.24)
    kit.cylinder("gold", 0,y,top-h*0.03, r*1.26,h*0.034,8)
    kit.cylinder("iron", 0,y,top, r*1.25,h*0.18,8,top=r*0.61)
    kit.cylinder("iron", 0,y,top+h*0.18, r*0.61,h*0.21,8,top=r*0.24)
    kit.cylinder("gold", 0,y,top+h*0.35, r*0.39,h*0.084,8)
    for i in range(8):
        a = i*math.pi/4
        foot = polar(y,r*0.817,base,a)
        capital = polar(y,r*1.016,top,a)
        kit.rod("iron", foot, capital, r*0.093, 6, top=r*0.074)
        knee = polar(y,r*0.62,top+h*0.182,a)
        kit.rod("iron", polar(y,r*1.24,top,a), knee, r*0.056)
        kit.rod("iron", knee, polar(y,r*0.28,top+h*0.38,a), r*0.051)
        kit.rod("iron", polar(y,r*1.15,top-h*0.038,a), polar(y,r*1.22,top+h*0.2,a), r*0.075, 6, top=r*0.009)
        for side in (-1,1):
            spring = polar(y,r*0.93,base+h*0.47,a)
            bend = polar(y,r*0.94,base+h*0.684,a+side*0.102)
            apex = polar(y,r*0.945,base+h*0.822,a+side*math.pi/8)
            kit.rod("iron", spring, bend, r*0.054, 5)
            kit.rod("iron", bend, apex, r*0.054, 5)
            kit.rod("iron", polar(y,r*0.885,base+h*0.251,a), polar(y,r*0.79,base+h*0.046,a+side*math.pi/8), r*0.051, 5)


def wide_lantern(kit: Kit) -> None:
    kit.box("stone", 0,0,0, 0.56,0.56,0.14)
    kit.cylinder("stone", 0,0,0.125, 0.295,0.31,8,top=0.213)
    kit.cylinder("iron", 0,0,0.391, 0.245,0.09,8)
    kit.cylinder("iron", 0,0,0.47, 0.194,0.55,8,top=0.115)
    kit.cylinder("iron", 0,0,1, 0.119,2.08,12,top=0.076)
    for i in range(8):
        a = i*math.pi/4
        kit.rod("iron", polar(0,0.203,0.48,a), polar(0,0.123,0.991,a), 0.036, 5, top=0.017)
        kit.rod("iron", polar(0,0.113,1.05,a), polar(0,0.095,2.24,a), 0.014, 5)
    for z,r in ((0.48,0.218), (0.98,0.167), (1.13,0.134), (2.21,0.128), (2.39,0.121), (2.962,0.136), (3.062,0.109)):
        kit.cylinder("gold", 0,0,z,r,0.047,12)
    kit.cylinder("iron", 0,0,3.04,0.106,0.26,8,top=0.008)
    kit.beam("iron", (0,0.23,3.02), (0,-1.25,3.02), 0.083,0.094)
    kit.rod("gold", (0,-1.25,3.02), (0,-1.387,3.02), 0.071,6,top=0.009)
    arm = [(0,0,2.273), (0,-0.113,2.322), (0,-0.217,2.414), (0,-0.328,2.605),
           (0,-0.49,2.784), (0,-0.72,2.904), (0,-0.964,2.956), (0,-1.163,3.014)]
    for start,end in zip(arm,arm[1:]):
        kit.rod("iron",start,end,0.046)
    spiral: list[Point] = []
    for i in range(19):
        a = -math.pi/2 + i*math.pi/8
        radius = 0.236 - 0.0097*i
        spiral.append((0,-0.262-radius*math.cos(a),2.807+radius*math.sin(a)))
    for start,end in zip(spiral,spiral[1:]):
        kit.rod("iron",start,end,0.028,5)
    kit.cylinder("iron", 0,-1.04,2.86,0.049,0.163,8)
    kit.cylinder("gold", 0,-1.04,1.925,0.017,0.129,8,top=0.106)
    cage(kit,-1.04,2.116,0.258,0.56,True)


def great_lamp(kit: Kit, lit: bool) -> None:
    kit.cylinder("iron", 0,0,0,0.62,0.213,12,top=0.485)
    kit.cylinder("gold", 0,0,0.187,0.52,0.059,12)
    kit.cylinder("iron", 0,0,0.232,0.38,0.212,8,top=0.25)
    kit.cylinder("iron", 0,0,0.44,0.224,1.162,8,top=0.159)
    kit.cylinder("iron", 0,0,1.521,0.225,0.225,8,top=0.349)
    for z, r in ((0.42,0.306), (0.563,0.249), (1.432,0.226), (1.581,0.285)):
        kit.cylinder("gold",0,0,z,r,0.061,8)
    for i in range(8):
        a = i*math.pi/4
        kit.rod("iron", polar(0,0.259,0.44,a), polar(0,0.193,1.55,a), 0.053, 6,top=0.034)
        kit.rod("iron", polar(0,0.199,1.264,a), polar(0,0.58,1.827,a), 0.047, 6,top=0.072)
    cage(kit,0,1.872,0.708,1.261,lit)
    kit.cylinder("iron",0,0,3.592,0.167,0.488,8,top=0.016)


def pillar_tracery(kit: Kit) -> None:
    for i in range(4):
        wall = Facade(kit,0.65,i)
        lancet(wall,"iron",0,0.749,2.471,0.563,0.354,0.048)
        surround(wall,0,0.742,2.463,0.557,0.351,0.101)
        wall.block("stone",0,0.594,0.057,0.998,0.192,0.157)
        for side in (-1,1):
            wall.panel("stone",[(0,0.776),(side*0.297,1.851),(side*0.215,1.851),(0,1.072)][::side],0.107,0.079)
            wall.panel("stone",[(side*0.297,1.851),(0,2.938),(0,2.642),(side*0.215,1.851)][::side],0.107,0.079)
        wall.panel("stone",[(0,1.475),(0.124,1.851),(0,2.236),(-0.124,1.851)],0.176,0.146)
        x,y,_ = wall.point(0.613,0,0)
        kit.cylinder("stone",x,y,0.387,0.143,2.821,8,top=0.117)
        kit.cylinder("iron",x,y,0.611,0.168,0.09,8)
        kit.cylinder("iron",x,y,3.016,0.161,0.09,8)
        kit.cylinder("stone",x,y,3.106,0.127,0.298,8,top=0.198)
        kit.cylinder("iron",x,y,3.714,0.118,0.156,8,top=0.055)
        wall.block("iron",0,3.231,0.036,1.28,0.143,0.108)
        wall.block("stone",0,3.328,0.04,1.32,0.205,0.106)
