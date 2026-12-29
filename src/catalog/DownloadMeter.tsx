import './download-meter.css';

export function DownloadMeter({ label, value }: { label: string; value?: number }) {
  return (
    <progress
      className="download-meter"
      aria-label={label}
      max={100}
      value={value === undefined ? undefined : Math.max(0, Math.min(100, value))}
    />
  );
}
