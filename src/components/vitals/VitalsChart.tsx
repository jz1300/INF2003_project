import {
  Chart as ChartJS, Legend, LinearScale, LineElement, PointElement, Tooltip,
  type ChartData, type ChartOptions, type ScriptableContext,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import type { TelemetryReading, VitalKey } from '../../types';
import { isOutOfRange, VITAL_LABELS } from '../../lib/vitals';
import styles from './VitalsChart.module.css';

// Register only the Chart.js parts we use (keeps the bundle small).
ChartJS.register(LineElement, PointElement, LinearScale, Tooltip, Legend);

type Point = { x: number; y: number };

/*
 * Chart colours mirror the tokens in styles/global.css (Chart.js draws on a
 * <canvas>, so it cannot read CSS variables directly).
 * Series 1/2 are the validated dataviz palette (colour-blind safe as a pair).
 */
const SERIES = ['#2a78d6', '#eb6834'];
const CRITICAL = '#d03b3b';
const SURFACE = '#ffffff';
const GRID = '#e8ecef';
const MUTED = '#6b7a86';
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function breach(vital: VitalKey, ctx: ScriptableContext<'line'>): boolean {
  const p = ctx.raw as Point | undefined;
  return p !== undefined && isOutOfRange(vital, p.y);
}

interface VitalsChartProps {
  title: string;
  /** Raw MongoDB time-series documents, any order. Empty array → empty chart. */
  readings: TelemetryReading[];
  /** One line per vital; blood pressure passes both systolic and diastolic. */
  vitals: VitalKey[];
}

/**
 * Line chart of one or more vitals over time.
 * x = timestamp (ms), y = value. Only out-of-range readings get a marker (red, ringed);
 * hovering anywhere shows every series' value at that time.
 */
export default function VitalsChart({ title, readings, vitals }: VitalsChartProps) {
  const sorted = [...readings].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const data: ChartData<'line', Point[]> = {
    datasets: vitals.map((vital, i) => ({
      label: VITAL_LABELS[vital],
      data: sorted.map((r) => ({ x: Date.parse(r.timestamp), y: r[vital] })),
      borderColor: SERIES[i % SERIES.length],
      backgroundColor: SERIES[i % SERIES.length],
      borderWidth: 2,
      tension: 0.25,
      pointRadius: (ctx: ScriptableContext<'line'>) => (breach(vital, ctx) ? 4 : 0),
      pointHoverRadius: 5,
      pointBackgroundColor: (ctx: ScriptableContext<'line'>) =>
        breach(vital, ctx) ? CRITICAL : SERIES[i % SERIES.length],
      pointBorderColor: SURFACE, // 2px surface ring keeps markers readable over the line
      pointBorderWidth: 2,
    })),
  };

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false, // live data: redraw instantly
    interaction: { mode: 'index', intersect: false }, // hover anywhere on the x-axis
    font: { family: FONT },
    plugins: {
      // A legend only when there is more than one line (the card title names a single series)
      legend: {
        display: vitals.length > 1,
        position: 'top',
        align: 'end',
        labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, color: MUTED, font: { family: FONT, size: 12 } },
      },
      tooltip: {
        backgroundColor: '#17222b',
        padding: 10,
        titleFont: { family: FONT, weight: 600 },
        bodyFont: { family: FONT },
        callbacks: {
          title: (items) => (items[0] ? new Date(items[0].parsed.x ?? 0).toLocaleString('en-SG') : ''),
          label: (item) => {
            const vital = vitals[item.datasetIndex];
            const value = item.parsed.y ?? 0;
            return ` ${VITAL_LABELS[vital]}: ${value}${isOutOfRange(vital, value) ? '  ⚠ out of range' : ''}`;
          },
        },
      },
    },
    scales: {
      x: {
        type: 'linear',
        grid: { color: GRID },
        border: { color: GRID },
        ticks: {
          color: MUTED,
          font: { family: FONT, size: 11 },
          maxTicksLimit: 6,
          callback: (value) =>
            new Date(Number(value)).toLocaleTimeString('en-SG', { hour: '2-digit', minute: '2-digit' }),
        },
      },
      y: {
        type: 'linear',
        grid: { color: GRID },
        border: { display: false },
        ticks: { color: MUTED, font: { family: FONT, size: 11 }, maxTicksLimit: 5 },
      },
    },
  };

  return (
    <figure className={styles.card}>
      <figcaption className={styles.title}>{title}</figcaption>
      <div className={styles.canvas}>
        <Line data={data} options={options} aria-label={`${title} trend chart`} role="img" />
        {sorted.length === 0 && <p className={styles.empty}>No readings in this time window</p>}
      </div>
    </figure>
  );
}
