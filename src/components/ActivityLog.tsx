import { useEffect, useState } from "react";
import { ActivityEntry, gitneat } from "../api";

interface Props {
  extended: boolean;
  onClose(): void;
}

const pad = (n: number) => String(n).padStart(2, "0");

function stamp(time: number): string {
  const d = new Date(time * 1000);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function ActivityLog({ extended, onClose }: Props) {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  useEffect(() => {
    void gitneat().activityLog().then(setEntries);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const shown = entries.filter((e) => extended || !e.read);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal activity-log" onMouseDown={(e) => e.stopPropagation()}>
        <div className="activity-head">
          <h3>Activity Logs</h3>
          <button className="keymaps-close" title="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="activity-tabs">
          <span className="activity-tab on">Repository</span>
        </div>
        <div className="activity-body">
          {shown.map((e, i) => (
            <div key={i} className={e.code === 0 ? "activity-line" : "activity-line failed"}>
              <span className="activity-time">{stamp(e.time)}</span> git {e.args} <span className="activity-ms">{e.code === 0 ? `${e.ms} ms` : `exit ${e.code}, ${e.ms} ms`}</span>
              {extended && e.stderr && <div className="activity-err">{e.stderr}</div>}
            </div>
          ))}
          {!shown.length && <div className="activity-empty">No activity yet.</div>}
        </div>
      </div>
    </div>
  );
}
