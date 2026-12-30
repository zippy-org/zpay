'use client'

import dynamic from 'next/dynamic'

/** react-apexcharts touches `window`: load it on the client only. */
export const Chart = dynamic(() => import('react-apexcharts'), { ssr: false, loading: () => <div className="zp-shimmer h-full min-h-[120px] w-full rounded-md" /> })
