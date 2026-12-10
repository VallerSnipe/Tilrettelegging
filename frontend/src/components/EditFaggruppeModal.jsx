// frontend/src/components/EditFaggruppeModal.jsx

import React, { useState, useEffect } from 'react';
import './Modal.css';

function EditFaggruppeModal({
    isOpen,
    onClose,
    onSave,
    title = 'Endre faggruppenavn',
    initialFaggruppe = '',
}) {
    const [faggruppeNavn, setFaggruppeNavn] = useState('');
    const [validationError, setValidationError] = useState('');

    useEffect(() => {
        if (isOpen) {
            setFaggruppeNavn(initialFaggruppe || '');
            setValidationError('');
        }
    }, [isOpen, initialFaggruppe]);

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) {
        return null;
    }

    const handleSubmit = (e) => {
        e.preventDefault();
        const trimmedFaggruppe = faggruppeNavn.trim();
        if (!trimmedFaggruppe) {
            setValidationError('Faggruppenavn kan ikke være tomt.');
            return;
        }
        onSave({ faggruppe_navn: trimmedFaggruppe });
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                <h2>{title}</h2>
                {validationError && <p className="error-message">{validationError}</p>}
                <form onSubmit={handleSubmit}>
                    <label className="modal-label" htmlFor="edit-faggruppe-navn">
                        Faggruppenavn:
                    </label>
                    <input
                        id="edit-faggruppe-navn"
                        type="text"
                        value={faggruppeNavn}
                        onChange={(e) => setFaggruppeNavn(e.target.value)}
                        placeholder="F.eks. A/REA3035"
                        autoFocus
                    />

                    <div className="modal-actions">
                        <button type="button" className="modal-button cancel" onClick={onClose}>
                            Avbryt
                        </button>
                        <button type="submit" className="modal-button confirm">
                            Lagre
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default EditFaggruppeModal;
