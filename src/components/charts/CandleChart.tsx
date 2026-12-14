'use client'

import type { IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import { useEffect, useRef } from 'react'

import type { Candle } from '@/lib/market-data/pacifica/client'

import { CHART, monoFamily } from './theme'

interface CandleChartProps {
  candles: Candle[]
  tickSize: number
  height?: number
  className?: string
  /** Price lines drawn on the chart: entry, liquidation, limit. */
  lines?: { price: number; label: string; color: string }[]
  /** Draw the volume histogram under the candles (off for series without traded volume). */
  showVolume?: boolean
}

const precisionOf = (tick: number) => Math.max(0, Math.min(8, Math.ceil(-Math.log10(tick || 1))))

/**
 * Candles plus a volume histogram. The chart is created once; new data is pushed through update() so the
 * view does not jump while the venue streams, and a full setData only happens when the market changes.
 */
export function CandleChart({ candles, tickSize, height = 360, className, lines, showVolume = true }: CandleChartProps) {
  const ref = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<{ candles: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'> | null } | null>(null)
  const lastRef = useRef<{ time: number; count: number }>({ time: 0, count: 0 })
  const dataRef = useRef(candles)
  const priceLines = useRef<ReturnType<ISeriesApi<'Candlestick'>['createPriceLine']>[]>([])
  useEffect(() => {
    dataRef.current = candles
  }, [candles])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let cancelled = false
    void import('lightweight-charts').then((lc) => {
      if (cancelled || !ref.current) return
      const precision = precisionOf(tickSize)
      const chart = lc.createChart(el, {
        autoSize: true,
        layout: { background: { type: lc.ColorType.Solid, color: CHART.bg }, textColor: CHART.text, fontFamily: monoFamily(), fontSize: 10, attributionLogo: false },
        grid: { vertLines: { color: CHART.grid }, horzLines: { color: CHART.grid } },
        rightPriceScale: { borderColor: CHART.border, scaleMargins: { top: 0.08, bottom: showVolume ? 0.22 : 0.08 } },
        timeScale: { borderColor: CHART.border, timeVisible: true, secondsVisible: false, rightOffset: 4 },
        crosshair: { mode: lc.CrosshairMode.Normal, vertLine: { color: CHART.ph2, labelBackgroundColor: '#0d1b11' }, horzLine: { color: CHART.ph2, labelBackgroundColor: '#0d1b11' } },
      })
      const cs = chart.addSeries(lc.CandlestickSeries, { upColor: CHART.ph, downColor: CHART.red, borderVisible: false, wickUpColor: CHART.ph2, wickDownColor: CHART.red, priceFormat: { type: 'price', precision, minMove: tickSize || Math.pow(10, -precision) } })
      const vs = showVolume ? chart.addSeries(lc.HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'vol', color: '#16c95a55', lastValueVisible: false, priceLineVisible: false }) : null
      if (vs) chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 }, visible: false })
      const rows = dataRef.current
      cs.setData(rows.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })))
      vs?.setData(rows.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? '#16c95a55' : '#ff555544' })))
      lastRef.current = { time: rows[rows.length - 1]?.time ?? 0, count: rows.length }
      chart.timeScale().fitContent()
      chartRef.current = chart
      seriesRef.current = { candles: cs, volume: vs }
    })
    return () => {
      cancelled = true
      chartRef.current?.remove()
      chartRef.current = null
      seriesRef.current = null
      priceLines.current = []
      lastRef.current = { time: 0, count: 0 }
    }
  }, [tickSize, showVolume])

  useEffect(() => {
    const s = seriesRef.current
    if (!s) return
    const last = candles[candles.length - 1]
    const prev = lastRef.current
    const incremental = last && prev.count > 0 && last.time >= prev.time && candles.length - prev.count <= 1
    if (incremental) {
      s.candles.update({ time: last.time as UTCTimestamp, open: last.open, high: last.high, low: last.low, close: last.close })
      s.volume?.update({ time: last.time as UTCTimestamp, value: last.volume, color: last.close >= last.open ? '#16c95a55' : '#ff555544' })
    } else {
      s.candles.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })))
      s.volume?.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? '#16c95a55' : '#ff555544' })))
      chartRef.current?.timeScale().fitContent()
    }
    lastRef.current = { time: last?.time ?? 0, count: candles.length }
  }, [candles])

  useEffect(() => {
    const s = seriesRef.current
    if (!s) return
    for (const l of priceLines.current) s.candles.removePriceLine(l)
    priceLines.current = (lines ?? []).map((l) => s.candles.createPriceLine({ price: l.price, color: l.color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: l.label }))
  }, [lines, candles.length])

  return <div ref={ref} style={{ height }} className={className} data-testid="candle-chart" />
}
