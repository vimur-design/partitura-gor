import React, { useRef } from 'react';
import { parseGrove, serializeGrove } from './grove-file.js';
import { Icon } from './Artwork.jsx';

export default function GroveFiles({ garden, onLoad, onMessage }) {
  const picker = useRef(null);
  const importNumber = useRef(0);
  function save() {
    const blob = new Blob([serializeGrove(garden)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'partitura-gor.grove.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function open(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const number = ++importNumber.current;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('Файл превышает 8 МБ.');
      const data = parseGrove(await file.text());
      if (number === importNumber.current) onLoad(data);
    } catch (error) {
      if (number === importNumber.current) onMessage(`Не удалось открыть рощу. ${error.message}`);
    }
  }
  return (
    <div className="grove-files" role="group" aria-label="Файл рощи">
      <button type="button" onClick={save}>
        <Icon name="save" size={15} />
        Сохранить рощу
      </button>
      <button type="button" onClick={() => picker.current.click()}>
        <Icon name="open" size={15} />
        Открыть рощу
      </button>
      <input
        ref={picker}
        type="file"
        accept=".json,application/json"
        aria-label="Файл рощи JSON"
        hidden
        onChange={open}
      />
    </div>
  );
}
