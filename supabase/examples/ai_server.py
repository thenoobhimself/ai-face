"""Server-only DB integration; encryption and biometric processing belong to the AI team.

Install: pip install -r supabase/examples/requirements.txt
The process must receive environment variables from its secret manager.
Never log tokens, media, ciphertext, embeddings or service credentials.
"""
import os
from supabase import create_client


def client():
    return create_client(os.environ['SUPABASE_URL'], os.environ['SUPABASE_SERVICE_ROLE_KEY'])


def enroll(ticket: str, model: str, dim: int, encrypt_in_memory):
    """encrypt_in_memory(modality) -> authenticated ciphertext bytes, including nonce/tag.

    The caller supplies a callback that processes the in-memory upload, encrypts the
    embedding with the server-managed key and discards raw media. No crypto here.
    A consumed ticket cannot be retried after failure; request a fresh invitation.
    """
    db = client()
    enrollment = db.rpc('validate_enrollment_ticket', {'ticket': ticket}).execute().data
    encrypted = encrypt_in_memory(enrollment['modality'])
    if not isinstance(encrypted, bytes) or not 29 <= len(encrypted) <= 65536:
        raise ValueError('Expected encrypted bytes with nonce and authentication tag')
    return db.rpc('save_template', {
        'owner_id': enrollment['owner_id'], 'member_id': enrollment['member_id'],
        'is_wearer': enrollment['member_id'] is None,
        'modality': enrollment['modality'], 'model': model, 'dim': dim,
        'embedding_enc': '\\x' + encrypted.hex(), 'quality': {},
    }).execute().data


def load_circle(verified_owner_id: str, modality: str):
    """Owner ID must come from a verified user session, never an untrusted request body.

    Revoke handling: invalidate any AI cache immediately and reload before recognition.
    The DB cannot erase a previously downloaded copy from server memory.
    """
    return client().rpc('get_circle_templates', {
        'owner_id': verified_owner_id, 'modality': modality,
    }).execute().data
