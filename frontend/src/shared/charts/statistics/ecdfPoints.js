export function ecdfPoints(points, log = false) {
  const values = points.map(point => point.value).sort((left, right) => left - right);
  if (!values.length) return [];
  const scale = value => log ? Math.log10(value + 1) : value;
  const result = [[scale(values[0]), 0]];
  values.forEach((value, index) => {
    if (index === values.length - 1 || value !== values[index + 1]) {
      result.push([scale(value), (index + 1) / values.length * 100]);
    }
  });
  return result;
}
