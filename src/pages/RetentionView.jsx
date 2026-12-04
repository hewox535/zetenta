import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchWithholding, setWithholdingStamped } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import WithholdingPrint from '../components/WithholdingPrint';
import { downloadWithholdingPdf, withholdingDocTitle } from '../lib/withholdingPdf';

export default function RetentionView() {
  const { id } = useParams();
  const { business } = useAuth();
  const [withholding, setWithholding] = useState(null);
  const [error, setError] = useState(null);
  const [stamping, setStamping] = useState(false);
  const [saving, setSaving] = useState(false);

  async function onDownload() {
    setSaving(true);
    try { await downloadWithholdingPdf(business, withholding); }
    catch (e) { setError(`No se pudo generar el PDF: ${e.message}`); }
    finally { setSaving(false); }
  }

  // Poner o quitar el sello sin pasar por el formulario: es lo que uno quiere
  // hacer justo cuando está viendo el comprobante y nota que le falta.
  async function onToggleStamp(on) {
    setStamping(true);
    try { setWithholding(await setWithholdingStamped(id, on)); }
    catch (e) { setError(e.message); }
    finally { setStamping(false); }
  }

  useEffect(() => {
    fetchWithholding(id).then(setWithholding).catch((e) => setError(e.message));
  }, [id]);

  // Al imprimir, el título del documento es el nombre que propone el navegador
  // para el PDF; es el mismo con el que lo guarda "Descargar PDF".
  useEffect(() => {
    if (!withholding) return;
    const prev = document.title;
    document.title = withholdingDocTitle(withholding);
    return () => { document.title = prev; };
  }, [withholding]);

  if (error) return <div className="page"><div className="form-error">{error}</div></div>;
  if (!withholding || !business) return <div className="page"><div className="empty">Cargando…</div></div>;

  return (
    <div className="page">
      <header className="page-head no-print">
        <div>
          <h1>Comprobante {withholding.number}</h1>
          <p className="page-sub">Vista previa idéntica al formato oficial. Descárgalo en PDF o imprímelo.</p>
        </div>
        <div className="page-actions ret-view-actions">
          {business.stamp_url && (
            <label className="sello-toggle">
              <input type="checkbox" checked={!!withholding.stamped} disabled={stamping}
                onChange={(e) => onToggleStamp(e.target.checked)} />
              Con sello
            </label>
          )}
          <Link to="/retentions" className="btn ghost">Volver</Link>
          <Link to={`/retentions/${withholding.id}/edit`} className="btn ghost">Editar</Link>
          <button className="btn ghost" onClick={() => window.print()}>Imprimir</button>
          <button className="btn primary" onClick={onDownload} disabled={saving}>
            {saving ? 'Generando…' : 'Descargar PDF'}
          </button>
        </div>
      </header>
      <WithholdingPrint business={business} withholding={withholding} />
    </div>
  );
}
