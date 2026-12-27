import math

from environment_kit import Kit


def votive(kit: Kit) -> None:
    for height, low, high, depth in (
        (0.0, 0.59, 0.55, 0.19),
        (0.19, 0.52, 0.43, 0.14),
        (0.33, 0.41, 0.35, 0.85),
        (1.18, 0.38, 0.51, 0.16),
        (1.34, 0.52, 0.52, 0.095),
        (1.435, 0.45, 0.19, 0.28),
        (1.715, 0.18, 0.05, 0.25),
    ):
        kit.cylinder("stone", 0, 0, height, low, depth, 8, high, yaw=math.pi / 8)
    for z, radius in ((0.36, 0.425), (1.11, 0.379), (1.44, 0.47)):
        kit.cylinder("iron", 0, 0, z, radius, 0.055, 8, yaw=math.pi / 8)
    for side in range(4):
        angle = side * math.pi / 2
        x, y = math.cos(angle), math.sin(angle)
        kit.rod("stone", (0.383*x, 0.383*y, 0.4), (0.332*x, 0.332*y, 1.18), 0.09, 5, top=0.064)
        kit.box("iron", 0.43*x, 0.43*y, 0.7, 0.04, 0.17, 0.17, yaw=angle, tilt_x=math.pi / 4)


def lantern_mount(kit: Kit, front: float) -> None:
    for z, radius, height, top in ((0.18, 0.29, 0.24, 0.21), (0.42, 0.23, 0.08, 0.23), (0.5, 0.19, 0.33, 0.15)):
        kit.cylinder("stone", 0, 0, z, radius, height, 8, top)
    for z in (0.82, 2.27, 3.12):
        kit.cylinder("iron", 0, 0, z, 0.183, 0.095, 8)
    kit.cylinder("iron", 0, 0, 3.28, 0.24, 0.32, 6, 0.028)
    kit.cylinder("iron", 0, front*1.05, 2.55, 0.3, 0.055, 8, 0.26)
    kit.cylinder("iron", 0, front*1.05, 2.05, 0.015, 0.15, 6, 0.124)
    for x in (-0.105, 0.105):
        kit.rod("iron", (x, 0, 3.22), (x, front*0.95, 3.02), 0.024, 5)
        kit.rod("iron", (x, front*0.05, 2.64), (x, front*0.51, 2.93), 0.03, 5)


def meridian(kit: Kit, back: float) -> None:
    center = 1.89
    for side in (-1, 1):
        x = side * 0.685
        for z, r, h, tip in ((-0.08, 0.215, 0.42, 0.21), (0.34, 0.21, 0.15, 0.24), (0.49, 0.23, 1.36, 0.15), (1.85, 0.24, 0.16, 0.24), (2.01, 0.21, 0.53, 0.018)):
            kit.cylinder("monument", x, back, z, r, h, 6, tip)
        for z, r in ((0.5, 0.26), (1.78, 0.2), (2.01, 0.235)):
            kit.cylinder("gold", x, back, z, r, 0.07, 6)
        kit.rod("glyph", (x, back-0.207, 0.66), (x, back-0.152, 1.66), 0.029, 5)
    for i in range(24):
        a, b = math.tau*i/24, math.tau*(i+1)/24
        for radius, thickness, y in ((0.91, 0.076, back), (0.69, 0.027, back-0.065)):
            kit.rod("gold", (radius*math.cos(a), y, center+radius*math.sin(a)), (radius*math.cos(b), y, center+radius*math.sin(b)), thickness, 6)
        if i % 2 == 0:
            x, z = math.cos(a), math.sin(a)
            reach = 1.19 if i % 6 == 0 else 1.02
            kit.rod("gold", (0.67*x, back-0.07, center+0.67*z), (reach*x, back, center+reach*z), 0.081, 5, top=0.015)
            kit.rod("glyph", (0.91*x, back-0.12, center+0.91*z), (0.91*x, back, center+0.91*z), 0.044, 4)


def gate(kit: Kit, front: float) -> None:
    for side in (-1, 1):
        x = 1.55 * side
        for z, r, h, top in ((0.48, 0.32, 0.2, 0.23), (0.68, 0.2, 1.75, 0.17), (2.43, 0.21, 0.23, 0.34)):
            kit.cylinder("stone", x, front*0.48, z, r, h, 8, top)
        for z in (0.65, 2.41):
            kit.cylinder("iron", x, front*0.48, z, 0.237, 0.055, 8)
        kit.box("stone", x, 0, 2.66, 1.01, 1.4, 0.19)
        for j in range(5):
            kit.box("wood", side*(0.12+j*0.215), -0.002, 0.05, 0.2, 0.034, 2.59)
        for z in (0.55, 1.45, 2.35):
            kit.box("iron", side*0.56, -0.045, z, 0.98, 0.036, 0.09)
            for j in (0.17, 0.92):
                kit.rod("iron", (side*j,-0.04,z+0.04), (side*j,-0.097,z+0.04), 0.038, 6)
    for i in range(-4, 5):
        kit.box("stone", i*0.43, 0, 3.37, 0.29, 1.39, 0.24)
    kit.box("stone", 0, front*0.57, 2.73, 0.56, 0.37, 0.82)
    kit.box("iron", 0, front*0.76, 2.88, 0.33, 0.04, 0.33, tilt_y=math.pi/4)


def slate_roof(kit: Kit, hw: float, hd: float, height: float, rise: float) -> None:
    run = hd + 0.45
    slope = math.atan2(rise, run)
    length = math.hypot(rise, run)
    width = 2*hw + 0.8
    for side in (-1, 1):
        kit.box("roof", 0, side*run/2, height + rise/2 - 0.12, width, length+0.12, 0.16, tilt_x=-side*slope)
        rows = 12
        for course in range(rows):
            t = (course + 0.5) / rows
            y = side*(run*t + 0.158*math.sin(slope))
            z = height + rise*(1-t) - 0.12 + 0.158*math.cos(slope)
            count = round(width / 0.45)
            pitch = width / count
            offset = (course % 2) / 2
            for tile in range(count + course % 2):
                left = max(0, tile-offset)*pitch
                right = min(count, tile+1-offset)*pitch
                x = (left + right - width)/2
                kit.box("roof", x, y, z, right-left-0.013, length/rows+0.036, 0.042, tilt_x=-side*(slope-0.13), jitter=0.007)
        kit.beam("wood", (-hw-0.42, side*run, height-0.12), (hw+0.42, side*run, height-0.12), 0.16, 0.16)
        for end in (-1,1):
            x = end*(hw+0.39)
            kit.beam("wood", (x, side*run, height-0.12), (x, 0, height+rise), 0.15, 0.18)
            kit.beam("wood", (end*(hw+0.12), side*hd, height), (end*(hw+0.12), 0, height+rise*0.93), 0.16, 0.16)
    kit.beam("iron", (-hw-0.42, 0, height+rise+0.03), (hw+0.42, 0, height+rise+0.03), 0.22, 0.18)
    caps = round(width / 0.58)
    for index in range(caps):
        left = -width/2 + index*width/caps
        kit.rod("roof", (left, 0, height+rise+0.06), (left+width/caps-0.018, 0, height+rise+0.06), 0.135, 8)


def archivolt(kit: Kit, spring: float, span: float) -> None:
    for side in (-1, 1):
        for inset in (0.14, 0.49):
            x = side*(span+inset)
            kit.cylinder("monument", x, -0.41, 0.65, 0.113, spring-0.85, 8, 0.092)
            for z in (0.68, spring-0.27):
                kit.cylinder("gold", x, -0.41, z, 0.14, 0.095, 8)
        kit.box("monument", side*(span+0.31), 0, spring-0.13, 0.93, 1.15, 0.13)
    for i in range(18):
        if i in (2,3):
            continue
        a,b = i*math.pi/18, (i+1)*math.pi/18
        for r, y, thickness in ((span+0.12, -0.415, 0.052), (span+0.49, -0.41, 0.074)):
            kit.rod("gold", (r*math.cos(a), y, spring+r*math.sin(a)), (r*math.cos(b), y, spring+r*math.sin(b)), thickness, 6)
        if i % 2 == 0 and i != 8:
            angle = a + math.pi/18
            dx, dz = math.cos(angle), math.sin(angle)
            kit.rod("monument", ((span+0.44)*dx, 0, spring+(span+0.44)*dz), ((span+0.76)*dx, 0, spring+(span+0.76)*dz), 0.17, 5, top=0.075)


def coping_brackets(kit: Kit, half: float, back: float, rim: float) -> None:
    for side in (-1,1):
        x = side*(half+0.28)
        for y in (-0.49,0.23):
            kit.box("gold", x, y, 0.02, 0.573, 0.105, rim-0.02)
            kit.rod("gold", (x, y, rim-0.04), (x,y,rim+0.046), 0.089, 6)
    for x in (-0.3, 0.3):
        kit.cylinder("monument", x, back, rim, 0.2, 0.12, 8, 0.16)
        kit.cylinder("gold", x, back, rim+0.12, 0.154, 0.08, 8)
        kit.cylinder("monument", x, back, rim+0.2, 0.15, 0.38, 8, 0.035)
