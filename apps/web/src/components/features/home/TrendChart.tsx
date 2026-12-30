'use client'

import { useMemo } from 'react'
import { buildChartOptions, CHART_COLORS, formatMoney, formatNumber } from '@/components/shared/page'
import { Chart } from '@/lib/charts'

/** Thin Stripe line chart with first/last date labels underneath. */
export const TrendChart = ({ labels, data, currency, height = 170, type = 'line' }: { labels: string[]; data: number[]; currency: string | null; height?: number; type?: 'line' | 'area' | 'bar' }) => {
  const options = useMemo(
    () =>
      buildChartOptions({
        colors: [CHART_COLORS.primary],
        stroke: { width: type === 'bar' ? 0 : 1.75 },
        fill: type === 'area' ? { type: 'gradient', gradient: { shadeIntensity: 0, opacityFrom: 0.18, opacityTo: 0, stops: [0, 95] } } : { type: 'solid', opacity: 1 },
        plotOptions: { bar: { columnWidth: '55%', borderRadius: 2 } },
        xaxis: { categories: labels, labels: { show: false }, axisBorder: { show: true } },
        yaxis: { min: 0, forceNiceScale: true, tickAmount: 3, labels: { formatter: (value: number) => (currency ? formatMoney(value, currency, { compact: true }) : formatNumber(Math.round(value))), minWidth: 0 } },
        tooltip: { y: { formatter: (value: number) => (currency ? formatMoney(value, currency) : formatNumber(value)) } },
        grid: { padding: { left: 0, right: 0, top: 0, bottom: 0 } },
      }),
    [labels, currency, type],
  )
  return (
    <div className="min-w-0">
      <div className="-mx-1">
        <Chart type={type} height={height} options={options} series={[{ name: currency ? 'Volume' : 'Count', data }]} />
      </div>
      <div className="-mt-3 flex justify-between pr-10 text-caption text-subdued">
        <span>{labels[0] ?? ''}</span>
        <span>{labels.length > 1 ? labels[labels.length - 1] : ''}</span>
      </div>
    </div>
  )
}
