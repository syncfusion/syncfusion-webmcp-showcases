// The heading of each section card.

import { TAG_ICON, Icon } from './Icon.jsx';

export function Head({ title, tag, note, noteTone, badge }) {
  return (
    <div className="desk-section-head"><span className={`desk-head-icon t-${TAG_ICON[tag] ?? 'bars'}`}><Icon name={TAG_ICON[tag] ?? 'bars'} size={15} /></span><h3>{title}</h3><span className="desk-tag">{tag}</span>
      {note && <span className={`desk-note ${noteTone ?? ''}`}>{note}</span>}
      {badge && <span className="desk-filter">{badge}</span>}
    </div>
  );
}
