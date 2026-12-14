'use client'

import type { IChartApi, UTCTimestamp } from 'lightweight-charts'
import { useEffect, useRef } from 'react'

import { CHART, monoFamily } from './theme'

export interface LinePoint {
  /** Unix seconds. */
  time: number
  value: number
}

export interface LineSpec {
  id: string
  color: string
  points: LinePoint[]
  area?: boolean
  width?: 1 | 2 | 3 | 4
  dashed?: boolean
}

interface LineChartProps {
  series: LineSpec[]
  height?: number
  className?: string
  /** Show hours on the time axis (hourly data). */
  timeVisible?: boolean
  precision?: number
  /** A horizontal reference line, e.g. 100 for an index base. */
  baseline?: number | null
  /** Marks on the first series' time axis. */
  markers?: { time: number; text: string; color?: string }[]
}

/**
 * A line chart on lightweight-charts (loaded on demand, the library is browser-only). The chart is rebuilt
 * when the series change: these are history views, not tickers, so a rebuild is cheap and simple.
 */
export function LineChart({ series, height = 260, className, timeVisible = false, precision = 2, baseline = null, markers }: LineChartProps) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let chart: IChartApi | null = null
    let cancelled = false
    void import('lightweight-charts').then((lc) => {
      if (cancelled || !ref.current) return
      chart = lc.createChart(el, {
        autoSize: true,
        layout: { background: { type: lc.ColorType.Solid, color: CHART.bg }, textColor: CHART.text, fontFamily: monoFamily(), fontSize: 10, attributionLogo: false },
        grid: { vertLines: { color: CHART.grid }, horzLines: { color: CHART.grid } },
        rightPriceScale: { borderColor: CHART.border },
        timeScale: { borderColor: CHART.border, timeVisible, secondsVisible: false },
        crosshair: { mode: lc.CrosshairMode.Normal, vertLine: { color: CHART.ph2, labelBackgroundColor: '#0d1b11' }, horzLine: { color: CHART.ph2, labelBackgroundColor: '#0d1b11' } },
        handleScroll: { mouseWheel: false },
        handleScale: { mouseWheel: false },
      })
      const first = series[0]
      for (const s of series) {
        const options = { color: s.color, lineWidth: s.width ?? 2, lineStyle: s.dashed ? lc.LineStyle.Dashed : lc.LineStyle.Solid, priceFormat: { type: 'price' as const, precision, minMove: Math.pow(10, -precision) }, priceLineVisible: false, lastValueVisible: s === first }
        const api = s.area ? chart.addSeries(lc.AreaSeries, { ...options, lineColor: s.color, topColor: `${s.color}33`, bottomColor: `${s.color}00` }) : chart.addSeries(lc.LineSeries, options)
        api.setData(s.points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })))
        if (s === first && baseline !== null) api.createPriceLine({ price: baseline, color: CHART.mute, lineWidth: 1, lineStyle: lc.LineStyle.Dotted, axisLabelVisible: true, title: '' })
        if (s === first && markers && markers.length) {
          lc.createSeriesMarkers(
            api,
            markers.map((m) => ({ time: m.time as UTCTimestamp, position: 'aboveBar' as const, color: m.color ?? CHART.amber, shape: 'arrowDown' as const, text: m.text })),
          )
        }
      }
      chart.timeScale().fitContent()
    })
    return () => {
      cancelled = true
      chart?.remove()
      chart = null
    }
  }, [series, timeVisible, precision, baseline, markers])
  return <div ref={ref} style={{ height }} className={className} data-testid="line-chart" />
}
