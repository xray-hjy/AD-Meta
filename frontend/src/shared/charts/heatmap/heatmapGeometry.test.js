import { transposeCellCamera } from './heatmapGeometry';

test.each([[1.1, 1.1], [64 / 24, 36 / 24], [36 / 24, 64 / 24]])(
  'transposition preserves the center cell and scale when cell aspect changes from %f to %f', (before, after) => {
    const previousPlot = { left: 180, top: 80, width: 540, height: 320 };
    const plot = { left: 100, top: 40, width: 630, height: 250 };
    const row = 47.5, column = 28.5, height = 24, k = 1.8;
    const camera = { k,
      x: previousPlot.left + previousPlot.width / 2 - column * height * before * k,
      y: previousPlot.top + previousPlot.height / 2 - row * height * k };
    const world = { width: height * after * 100, height: height * 100 };
    const next = transposeCellCamera({ camera, previousPlot, plot, world }, before, after);
    expect(next.k).toBe(k);
    expect((plot.left + plot.width / 2 - next.x) / (height * after * k)).toBeCloseTo(row);
    expect((plot.top + plot.height / 2 - next.y) / (height * k)).toBeCloseTo(column);
  },
);
