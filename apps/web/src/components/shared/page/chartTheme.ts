import type { ApexOptions } from 'apexcharts'

export const CHART_COLORS = {
  primary: '#8544FA',
  comparison: '#a3acba',
  series: ['#8544FA', '#0094FE', '#3B0F8C', '#AE76FC', '#A3ACBA', '#01B9F6'],
  grid: '#ebeef1',
  label: '#687385',
}

/**
 * Stripe-like chart chrome for react-apexcharts: thin lines, no toolbar,
 * dotted horizontal grid, axis labels in the subdued text colour.
 * Merge page-specific options on top (series colours, formatters…).
 */
export const buildChartOptions = (overrides: ApexOptions = {}): ApexOptions => {
  const base: ApexOptions = {
    chart: {
      fontFamily:
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
      toolbar: { show: false },
      zoom: { enabled: false },
      animations: { enabled: false },
      parentHeightOffset: 0,
      background: 'transparent',
    },
    colors: CHART_COLORS.series,
    stroke: { width: 2, curve: 'straight', lineCap: 'round' },
    dataLabels: { enabled: false },
    legend: {
      show: false,
      fontSize: '12px',
      labels: { colors: CHART_COLORS.label },
      markers: { size: 4 },
    },
    grid: {
      borderColor: CHART_COLORS.grid,
      strokeDashArray: 2,
      xaxis: { lines: { show: false } },
      yaxis: { lines: { show: true } },
      padding: { left: 4, right: 4, top: 0, bottom: 0 },
    },
    xaxis: {
      axisBorder: { show: true, color: CHART_COLORS.grid },
      axisTicks: { show: false },
      labels: {
        style: { colors: CHART_COLORS.label, fontSize: '12px' },
        hideOverlappingLabels: true,
      },
      tooltip: { enabled: false },
      crosshairs: {
        stroke: { color: CHART_COLORS.comparison, width: 1, dashArray: 0 },
      },
    },
    yaxis: {
      opposite: true,
      tickAmount: 4,
      labels: {
        style: { colors: CHART_COLORS.label, fontSize: '12px' },
      },
    },
    tooltip: {
      theme: 'light',
      style: { fontSize: '12px' },
      x: { show: true },
      marker: { show: true },
    },
    markers: { size: 0, hover: { size: 4 } },
    fill: { type: 'solid', opacity: 1 },
  }

  return deepMerge(base, overrides)
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const deepMerge = <T>(target: T, source: unknown): T => {
  if (!isPlainObject(source)) return target
  const output: Record<string, unknown> = { ...(target as Record<string, unknown>) }
  for (const [key, value] of Object.entries(source)) {
    const current = output[key]
    output[key] =
      isPlainObject(current) && isPlainObject(value)
        ? deepMerge(current, value)
        : value
  }
  return output as T
}
