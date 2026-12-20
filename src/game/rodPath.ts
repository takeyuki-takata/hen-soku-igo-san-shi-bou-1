export interface RodPathGeometry {
  outline: string; // Closed triple-lobed silhouette centered at (0, 0), horizontal
  highlight: string; // Open flowing glossy ribbon along top crest (rotates to right edge at +90deg)
}

/**
 * 3つの碁石を滑らかなくびれ（外接円弧フィレット）で繋いだ
 * 三子棒（さんしぼう）のG1連続SVGパスを生成する。
 *
 * @param cell        隣接する交点同士の間隔
 * @param radius      各石（こぶ）の半径
 * @param waistFactor くびれ最小半幅の半径比（0.45 付近が最も端正）
 * @param insetRatio  光沢リボンの外周からの内側オフセット比
 */
export function buildSanshiboPaths(
  cell: number,
  radius: number,
  waistFactor = 0.45,
  insetRatio = 0.31,
): RodPathGeometry {
  const halfD = cell / 2;
  const w = radius * waistFactor;

  // 2つの石(半径R)と中央のくびれ円弧(半径rf)が外接するための厳密解
  const rf = (halfD * halfD + w * w - radius * radius) / (2 * (radius - w));
  const h = w + rf;
  const hyp = radius + rf;

  // 接点オフセット（各円の中心からの相対座標）
  const tx = (halfD / hyp) * radius;
  const ty = (h / hyp) * radius;

  const f = (n: number) => n.toFixed(2);

  // 横向き本体アウトライン（中心 0,0）
  const outline = [
    `M ${f(-cell + tx)} ${f(ty)}`,
    // 左端の石（下接点 -> 左端 -> 上接点）
    `A ${f(radius)} ${f(radius)} 0 1 1 ${f(-cell + tx)} ${f(-ty)}`,
    // 上・左のくびれ
    `A ${f(rf)} ${f(rf)} 0 0 0 ${f(-tx)} ${f(-ty)}`,
    // 中央・上のこぶ
    `A ${f(radius)} ${f(radius)} 0 0 1 ${f(tx)} ${f(-ty)}`,
    // 上・右のくびれ
    `A ${f(rf)} ${f(rf)} 0 0 0 ${f(cell - tx)} ${f(-ty)}`,
    // 右端の石（上接点 -> 右端 -> 下接点）
    `A ${f(radius)} ${f(radius)} 0 1 1 ${f(cell - tx)} ${f(ty)}`,
    // 下・右のくびれ
    `A ${f(rf)} ${f(rf)} 0 0 0 ${f(tx)} ${f(ty)}`,
    // 中央・下のこぶ
    `A ${f(radius)} ${f(radius)} 0 0 1 ${f(-tx)} ${f(ty)}`,
    // 下・左のくびれ
    `A ${f(rf)} ${f(rf)} 0 0 0 ${f(-cell + tx)} ${f(ty)}`,
    'Z',
  ].join(' ');

  // 外周と厳密に平行な光沢リボン（両端が外縁から飛び出さないよう肩の位置で穏やかに開始・終了）
  const inset = radius * insetRatio;
  const rIn = radius - inset;
  const rfIn = rf + inset;
  const txIn = (halfD / hyp) * rIn;
  const tyIn = (h / hyp) * rIn;

  // 外縁から十分に内側の肩角度（36度）で収める
  const endAngle = (36 * Math.PI) / 180;
  const startX = -cell - rIn * Math.cos(endAngle);
  const startY = -rIn * Math.sin(endAngle);
  const endX = cell + rIn * Math.cos(endAngle);
  const endY = -rIn * Math.sin(endAngle);

  const highlight = [
    `M ${f(startX)} ${f(startY)}`,
    `A ${f(rIn)} ${f(rIn)} 0 0 1 ${f(-cell + txIn)} ${f(-tyIn)}`,
    `A ${f(rfIn)} ${f(rfIn)} 0 0 0 ${f(-txIn)} ${f(-tyIn)}`,
    `A ${f(rIn)} ${f(rIn)} 0 0 1 ${f(txIn)} ${f(-tyIn)}`,
    `A ${f(rfIn)} ${f(rfIn)} 0 0 0 ${f(cell - txIn)} ${f(-tyIn)}`,
    `A ${f(rIn)} ${f(rIn)} 0 0 1 ${f(endX)} ${f(endY)}`,
  ].join(' ');

  return { outline, highlight };
}
