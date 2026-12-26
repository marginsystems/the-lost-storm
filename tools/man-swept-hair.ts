import { Vector3 } from 'three';
import { Groom } from './man-hair-groom.ts';

type Point = readonly [number, number, number];
type Lock = readonly [number, ...Point[]];

const SWEEP: readonly Lock[] = [
  [10, [-28, 1766, 74], [-18, 1794, 81], [11, 1818, 70], [46, 1812, 59], [75, 1786, 43], [93, 1768, 12], [86, 1769, -22]],
  [9, [-28, 1767, 77], [-7, 1794, 86], [21, 1805, 82], [54, 1798, 66], [78, 1773, 50], [91, 1759, 21], [94, 1762, -5]],
  [7, [-27, 1758, 77], [-9, 1780, 87], [24, 1794, 90], [54, 1785, 75], [78, 1755, 45], [95, 1744, 6]],
  [7, [-26, 1759, 80], [-11, 1774, 86], [23, 1786, 88], [49, 1779, 80], [63, 1763, 69], [74, 1759, 57]],
  [4, [-17, 1762, 80], [7, 1776, 86], [31, 1778, 84], [50, 1766, 76], [69, 1741, 59]],
  [6, [36, 1788, 77], [11, 1782, 88], [-12, 1768, 90], [-16, 1750, 91], [-10, 1738, 94]],
  [2, [28, 1780, 77], [3, 1774, 89], [-17, 1760, 91], [-21, 1743, 90]],
  [0.61, [-32, 1771, 72], [-16, 1774, 87], [-2, 1766, 91], [1, 1758, 93], [-1, 1747, 95]],
  [3.7, [-40, 1782, 70], [-29, 1773, 84], [-22, 1760, 85], [-27, 1744, 87]],
  [3, [-31, 1793, 64], [-24, 1782, 84], [-20, 1766, 86], [-25, 1751, 83]],
  [3, [-33, 1766, 74], [-23, 1783, 84], [-7, 1793, 87], [23, 1796, 91], [48, 1787, 84]],
  [3.5, [-25, 1764, 72], [-34, 1773, 79], [-51, 1770, 69], [-60, 1746, 57], [-55, 1735, 62]],
  [6, [-31, 1773, 73], [-45, 1783, 77], [-62, 1776, 63], [-73, 1753, 42], [-83, 1747, 28]],
  [8, [-26, 1785, 74], [-45, 1799, 71], [-64, 1790, 60], [-78, 1776, 38], [-80, 1754, 25], [-87, 1752, 7]],
  [8, [-24, 1787, 67], [-44, 1809, 65], [-65, 1805, 47], [-78, 1788, 31], [-89, 1769, -6]],
  [10, [-25, 1787, 64], [-10, 1819, 69], [12, 1836, 50], [43, 1834, 30], [73, 1812, 6], [86, 1782, -23], [83, 1772, -41]],
  [9, [-24, 1800, 41], [-3, 1825, 55], [24, 1842, 33], [54, 1834, 12], [76, 1812, -13], [85, 1791, -36]],
  [9, [-28, 1793, 25], [-13, 1818, 20], [26, 1841, 19], [56, 1833, -2], [74, 1809, -31], [80, 1797, -60]],
  [8, [-25, 1794, 6], [-12, 1823, 12], [8, 1838, -7], [44, 1828, -33], [64, 1811, -50], [73, 1797, -60]],
  [10, [-24, 1794, -8], [-9, 1833, -6], [14, 1840, -22], [38, 1828, -48], [58, 1796, -72]],
  [8, [-25, 1796, -24], [1, 1829, -28], [17, 1835, -42], [37, 1820, -64], [49, 1784, -83]],
  [9, [59, 1792, -18], [67, 1800, -52], [62, 1794, -76], [46, 1779, -95], [37, 1757, -107]],
  [8, [48, 1801, -24], [56, 1806, -61], [53, 1799, -82], [39, 1782, -100], [31, 1762, -108]],
  [6, [-19, 1801, -41], [-7, 1818, -55], [8, 1821, -73], [18, 1800, -96], [23, 1760, -110]],
  [6, [-25, 1803, -20], [-32, 1812, -53], [-23, 1802, -88], [-4, 1779, -107], [-4, 1748, -108]],
  [7, [-22, 1798, 44], [-42, 1813, 47], [-65, 1812, 33], [-83, 1783, 4], [-86, 1772, -31]],
  [7, [-22, 1802, 22], [-42, 1817, 24], [-63, 1816, 7], [-79, 1795, -20], [-82, 1770, -43]],
  [7, [-25, 1805, 1], [-46, 1818, 0], [-62, 1814, -16], [-74, 1790, -48], [-69, 1778, -66]],
  [7, [-21, 1802, -19], [-42, 1816, -22], [-58, 1814, -43], [-65, 1798, -75], [-53, 1779, -86]],
  [8, [-43, 1812, 12], [-48, 1814, -23], [-61, 1809, -44], [-68, 1792, -61], [-60, 1778, -80]],
  [10, [-33, 1790, 23], [-39, 1814, 17], [-35, 1821, -19], [-45, 1815, -51], [-59, 1794, -72], [-55, 1758, -78]],
  [7, [-22, 1789, 37], [-26, 1815, 26], [-21, 1824, -9], [-29, 1818, -44], [-44, 1804, -68], [-48, 1780, -88]],
  [9, [-21, 1797, 24], [1, 1828, 42], [24, 1836, 35], [58, 1820, 8], [75, 1798, -9], [81, 1778, -39]],
  [9, [-34, 1798, 12], [-39, 1820, 22], [-57, 1822, 7], [-77, 1801, -19], [-80, 1775, -42]],
  [6, [-19, 1795, -44], [-44, 1810, -61], [-50, 1797, -88], [-29, 1777, -104], [-23, 1764, -107]],
];

const SIDEBURNS: readonly Lock[] = [
  [9, [58, 1749, 36], [70, 1732, 37], [74, 1720, 22], [76, 1704, 14], [74, 1688, 11]],
  [7, [66, 1745, 35], [70, 1726, 33], [74, 1710, 25], [75, 1691, 18], [72, 1676, 13]],
  [6, [67, 1742, 37], [70, 1726, 28], [76, 1719, 15], [78, 1711, -1]],
  [3, [62, 1747, 36], [65, 1738, 49], [73, 1718, 36], [75, 1701, 23], [72, 1687, 18]],
];

const TEMPLE: readonly Lock[] = [
  ...SIDEBURNS,
  [9, [51, 1759, 59], [60, 1752, 53], [65, 1739, 48], [74, 1724, 31], [79, 1718, 20]],
  [8, [49, 1770, 60], [56, 1762, 62], [61, 1747, 53], [66, 1731, 46], [69, 1723, 41]],
  [4, [48, 1783, 62], [53, 1770, 67], [56, 1754, 63], [64, 1736, 51], [66, 1728, 48]],
  [6, [59, 1762, 44], [62, 1745, 51], [67, 1726, 46], [74, 1707, 29], [73, 1687, 21]],
  [4, [69, 1746, 36], [69, 1732, 43], [72, 1714, 36], [75, 1697, 22], [72, 1679, 19]],
  [4, [63, 1743, 38], [69, 1734, 43], [78, 1727, 29], [82, 1729, 8]],
  [5, [65, 1750, 34], [75, 1743, 36], [82, 1737, 20], [81, 1736, -6], [79, 1720, -26]],
  [6, [72, 1759, 3], [84, 1747, -22], [80, 1738, -43], [70, 1717, -69]],
  [4, [60, 1740, -58], [70, 1714, -60], [68, 1699, -63], [64, 1670, -64], [69, 1654, -61]],
];

const TIED: readonly Lock[] = [
  ...SIDEBURNS,
  [10, [38, 1763, 60], [48, 1760, 68], [61, 1740, 54], [71, 1731, 34], [76, 1727, 10]],
  [8, [41, 1760, 58], [52, 1754, 64], [61, 1737, 55], [67, 1721, 42], [70, 1708, 29]],
  [9, [14, 1781, 59], [38, 1771, 70], [49, 1760, 68], [61, 1748, 56], [71, 1741, 36], [79, 1745, 1], [77, 1752, -23]],
  [9, [8, 1773, 65], [25, 1778, 73], [48, 1770, 68], [65, 1754, 51], [76, 1752, 30], [81, 1755, 1], [79, 1756, -23]],
  [8, [13, 1773, 61], [41, 1785, 66], [62, 1775, 49], [78, 1764, 24], [83, 1767, -8], [75, 1764, -44]],
  [8, [16, 1779, 61], [45, 1793, 56], [63, 1785, 38], [79, 1775, -3], [72, 1777, -42]],
  [4, [21, 1771, 65], [44, 1765, 73], [59, 1747, 58], [65, 1725, 49], [71, 1709, 33]],
  [2, [34, 1774, 61], [49, 1766, 67], [55, 1746, 67], [59, 1728, 61]],
  [5, [57, 1749, 49], [67, 1724, 46], [72, 1712, 36], [75, 1690, 23], [73, 1675, 18]],
  [1.3, [55, 1746, 49], [65, 1730, 50], [71, 1711, 40], [72, 1680, 24]],
];

function longLocks(groom: Groom): void {
  for (let i: number = -15; i <= 15; i += 1) {
    const angle: number = i * 0.104;
    const t: number = Math.sin(angle);
    const arc: number = Math.cos(angle);
    const wave: number = Math.sin(i * 2.463);
    const guide: Vector3[] = [
      new Vector3(27 * t, 1818, -28 - 27 * arc),
      new Vector3(62 * t + 3 * wave, 1806, -21 - 76 * arc),
      new Vector3(87 * t - 4 * wave, 1773, -21 - 100 * arc),
      new Vector3(91 * t + 3 * wave, 1729, -22 - 113 * arc),
      new Vector3(98 * t + 4 * wave, 1684, -20 - 137 * arc),
      new Vector3(111 * t - 3 * wave, 1644 + 5 * wave, -19 - 151 * arc),
      new Vector3(103 * t - 6 * wave, 1620 + 8 * wave - 12 * arc, -14 - 151 * arc),
      new Vector3(89 * t + 3 * wave, 1608 + 12 * wave - 16 * arc, -16 - 131 * arc),
    ];
    groom.lock(guide, 9 + wave, i + 0.61);
    if (i % 2 === 0) {
      const loose: Vector3[] = guide.map((p: Vector3, j: number): Vector3 => new Vector3(p.x + t * j, p.y + 2 * wave + 6, p.z - 5 * arc + 7 * Math.sin(j + i)));
      groom.lock(loose, 2 + 0.83 * wave, i + 0.12);
    }
  }
}

function lowTie(groom: Groom): void {
  for (let i: number = 0; i < 13; i += 1) {
    const angle: number = i * Math.PI * 2 / 13;
    const x: number = Math.sin(angle);
    const z: number = Math.cos(angle);
    const wave: number = Math.sin(i * 4.621);
    groom.lock([
      new Vector3(-4 + 5 * x, 1693, -101 + 4 * z),
      new Vector3(-4 + 10 * x, 1661, -124 + 9 * z),
      new Vector3(-8 + 16 * x, 1646, -131 + 14 * z),
      new Vector3(-5 + 14 * x, 1624, -145 + 12 * z),
      new Vector3(1 + 11 * x, 1608 + 6 * wave, -152 + 9 * z),
      new Vector3(7 + 9 * x, 1599 + 11 * wave, -150 + 8 * z),
    ], 7.5 + 1.1 * wave, i);
  }
  for (let i: number = -1; i < 2; i += 1) {
    const y: number = 1664 + i * 4;
    groom.lock([
      new Vector3(-3, y - 7, -110),
      new Vector3(-18, y - 6, -117),
      new Vector3(-13, y + 3, -133),
      new Vector3(1, y + 6, -136),
      new Vector3(10, y + 1, -125),
      new Vector3(5, y - 9, -110),
    ], 4.7, i + 0.2);
  }
}

function gathered(groom: Groom, low: boolean): void {
  for (let i: number = -9; i <= 9; i += 1) {
    const t: number = Math.sin(i * 0.144);
    const arc: number = Math.cos(i * 0.144);
    const wave: number = Math.sin(i * 2.78);
    const fall: Vector3[] = [
      new Vector3(35 * t, 1801, -25 - 34 * arc),
      new Vector3(62 * t + 4 * wave, 1790, -25 - 69 * arc),
      new Vector3(79 * t, 1764, -28 - 91 * arc),
      new Vector3(80 * t - 4 * wave, 1736 + 6 * wave, -24 - 106 * arc),
      new Vector3(65 * t + wave, 1714 + 4 * wave, -45 - 85 * arc),
      new Vector3(41 * t, 1698, -70 - 50 * arc),
      new Vector3(10 * t - 4, low ? 1669 : 1660, low ? -120 : -97),
    ];
    groom.lock(fall, 9 + 1.25 * wave, i + 0.5);
  }
  if (low) lowTie(groom);
}

type Length = 'Hair_Man_TiedUp' | 'Hair_Man_LowTie' | 'Hair_Man_Long';

export const LONG_STYLES: readonly Length[] = ['Hair_Man_TiedUp', 'Hair_Man_LowTie', 'Hair_Man_Long'];

export function flowingHair(style: Length): Groom {
  const long: boolean = style === 'Hair_Man_Long';
  const groom = new Groom();
  for (const sign of [-1, 1]) {
    for (const [index, [radius, ...points]] of TIED.entries()) {
      const guide = points.map(([x, y, z]: Point): Vector3 => new Vector3(sign * x, y, z));
      if (long && index < SIDEBURNS.length) {
        const tip: Vector3 | undefined = guide.at(-1);
        if (tip !== undefined) guide.push(new Vector3(74 * sign, tip.y - 24, tip.z - 5));
      }
      groom.lock(guide, radius, index + 0.44 * sign);
    }
  }
  if (long) longLocks(groom);
  else gathered(groom, style === 'Hair_Man_LowTie');
  return groom;
}

function nape(groom: Groom): void {
  for (let i: number = -10; i <= 10; i += 1) {
    const a: number = i * 0.096;
    const arc: number = Math.cos(a);
    const t: number = Math.sin(a);
    const wave: number = Math.sin(i * 1.64);
    const y: number = 1653 + 11 * t * t + 4 * wave;
    const guide: Vector3[] = [
      new Vector3(56 * t - 7, 1810 - 15 * t * t, -74 * arc),
      new Vector3(78 * t - 6 * arc, 1774, -102 * arc - 6 * t * t),
      new Vector3(85 * t + 2 * wave, 1735 + 4 * wave, -109 * arc - 12 * t * t),
      new Vector3(81 * t + 3 * wave, 1699, -109 * arc - 10 * t * t),
      new Vector3(80 * t - 2 * wave, 1673 + 5 * t * t, -101 * arc - 9 * t * t),
      new Vector3(72 * t - 5 * wave, y, -88 * arc - 5 * t * t),
    ];
    groom.lock(guide, 8.5 - 1.7 * wave, i + 0.43);
    const arcGuide: Vector3[] = [
      new Vector3(57 * t, 1808 - 7 * t * t, -77 * arc),
      new Vector3(80 * t + 4 * arc, 1774, -105 * arc - 8 * t * t),
      new Vector3(88 * t + 5 * arc, 1747 + 6 * wave, -111 * arc - 10 * t * t),
      new Vector3(83 * t + 2 * wave, 1720 + 5 * wave, -113 * arc - 12 * t * t),
      new Vector3(82 * t - 8 * wave, 1699 + 12 * wave, -111 * arc - 16 * t * t),
    ];
    groom.lock(arcGuide, 5 + 1.2 * wave, i + 0.82);
  }
}

function quiff(p: Vector3): Vector3 {
  const front: number = Math.min(1, Math.max(0, (p.z + 42) / 107));
  const lift: number = Math.min(1, Math.max(0, (p.y - 1740) / 65));
  const crest: number = Math.max(0, (p.y - 1815) / 27);
  return new Vector3(-p.x - 8 * lift * front, p.y + front * (5 + 10 * lift) - 5 * crest, p.z + front * (-5 + 11 * lift + 3 * crest));
}

export function sweptHair(raised: boolean): Groom {
  const groom = new Groom();
  const groups: Lock[] = [...SWEEP];
  for (const sign of [-1, 1]) {
    for (const [radius, ...points] of TEMPLE) groups.push([radius, ...points.map(([x, y, z]: Point): Point => [sign * x, y, z])]);
  }
  for (const [index, [radius, ...points]] of groups.entries()) {
    const guide: Vector3[] = points.map((p: Point): Vector3 => raised ? quiff(new Vector3(...p)) : new Vector3(...p));
    groom.lock(guide, radius, index);
    if (radius < 3) continue;
    const side: number = index % 2 === 0 ? 1 : -1;
    const offset = (p: Vector3, i: number): Vector3 => {
      const normal: Vector3 = p.clone().sub(new Vector3(0, 1724, -8)).normalize();
      const tangent: Vector3 = (guide[i + 1] ?? p).clone().sub(guide[i - 1] ?? p);
      const across: Vector3 = tangent.cross(normal).normalize();
      const span: number = Math.sin(i * Math.PI / (guide.length - 1));
      const depth: number = Math.min(1, Math.max(0, (1832 - p.y) / 30));
      return p.clone().addScaledVector(normal, span * radius * (depth * 0.58 - 0.21)).addScaledVector(across, side * radius * (0.54 + depth * (0.26 + 0.5 * Math.sin(i + index))));
    };
    groom.lock(guide.map(offset), index % 3 === 0 ? 0.63 : 1.21, index + 0.6);
  }
  nape(groom);
  return groom;
}
