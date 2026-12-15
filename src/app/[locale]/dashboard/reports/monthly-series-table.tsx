import { formatCents } from '@/lib/money';
import type { StatsResponseDto } from '@/lib/schemas/stats';
import { formatMinutes, formatMonthYear } from '@/lib/time';
import styles from './monthly-series-table.module.css';

type Props = {
  series: StatsResponseDto['series'];
  locale: 'it' | 'en';
  title: string;
  month: string;
  revenue: string;
  hours: string;
};

export function MonthlySeriesTable({ series, locale, title, month, revenue, hours }: Props) {
  return (
    <details className={`card ${styles.series}`}>
      <summary className="card-title">{title}</summary>
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">{month}</th>
            <th scope="col">{revenue}</th>
            <th scope="col">{hours} (h:mm)</th>
          </tr>
        </thead>
        <tbody>
          {series.months.map((bucket, index) => (
            <tr key={bucket}>
              <th scope="row">{formatMonthYear(new Date(`${bucket}-15T12:00:00Z`), locale)}</th>
              <td className="num">{formatCents(series.revenueCents[index], locale)}</td>
              <td className="num">{formatMinutes(series.flightMinutes[index])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
