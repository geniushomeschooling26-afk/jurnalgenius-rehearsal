import { avColor } from '../journalUtils.js';
import { siswaMeta } from '../../../data.js';

export function SectionHeader({ eyebrow, title, sub }) {
  return (
    <div className="sec-hdr">
      <div className="sec-eyebrow">{eyebrow}</div>
      <div className="sec-title">{title}</div>
      <div className="sec-sub" dangerouslySetInnerHTML={{ __html: sub }} />
    </div>
  );
}

export function Card({ title, children }) {
  return <div className="card"><div className="card-title">{title}</div>{children}</div>;
}

export function StudentIdentity({ student, attendance = false }) {
  return (
    <div className="student-identity">
      <div className="av student-av" style={{ background: avColor(student.id) }}>{student.nama.substring(0, 2).toUpperCase()}</div>
      <div>
        <div className="student-name">{student.nama}</div>
        <div className="student-meta">{siswaMeta(student)}{attendance && <> · <span className="present-label">✅ Hadir</span></>}</div>
      </div>
    </div>
  );
}

export function WritingExamples({ label, groups, onPick }) {
  return (
    <details className="writing-examples">
      <summary>💡 Lihat contoh {label}</summary>
      <div className="writing-examples-body">
        <p>Contoh hanya bantuan menulis. Setelah dipilih, teks tetap bisa diedit.</p>
        {groups.map((group) => (
          <div className="writing-example-group" key={group.title}>
            <div className="writing-example-title">{group.title}</div>
            <div className="writing-example-list">
              {group.presets.map((preset) => (
                <button type="button" key={`${group.title}-${preset.label}`} onClick={() => onPick(preset.text)}>
                  <strong>{preset.label}</strong>
                  <span>{preset.text}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
