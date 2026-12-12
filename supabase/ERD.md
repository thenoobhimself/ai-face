# Database relationships

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : signup
    PROFILES ||--o{ INVITATIONS : creates
    PROFILES ||--o{ CIRCLE_MEMBERS : owns
    CIRCLE_MEMBERS ||--|| CONSENTS : records
    PROFILES ||--o{ ENROLLMENT_TICKETS : authorizes
    CIRCLE_MEMBERS o|--o{ ENROLLMENT_TICKETS : enrolls
    PROFILES ||--o{ BIOMETRIC_TEMPLATES : owns
    CIRCLE_MEMBERS o|--o{ BIOMETRIC_TEMPLATES : identifies
    PROFILES ||--o{ AUDIT_LOG : records
    PROFILES {
        uuid id PK,FK
        text display_name
        jsonb settings
    }
    INVITATIONS {
        uuid id PK
        uuid owner_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }
    CIRCLE_MEMBERS {
        uuid id PK
        uuid owner_id FK
        text display_name
        text relationship
        text status
    }
    CONSENTS {
        uuid id PK
        uuid member_id FK,UK
        text consent_version
        boolean allow_face
        boolean allow_voice
        text revoke_token_hash UK
        timestamptz revoked_at
    }
    ENROLLMENT_TICKETS {
        uuid id PK
        uuid owner_id FK
        uuid member_id FK
        text modality
        text ticket_hash UK
        timestamptz used_at
        timestamptz saved_at
    }
    BIOMETRIC_TEMPLATES {
        uuid id PK
        uuid owner_id FK
        uuid member_id FK
        boolean is_wearer
        text modality
        text model
        int dim
        bytea embedding_enc
        jsonb quality
    }
    AUDIT_LOG {
        uuid id PK
        uuid owner_id FK
        text actor
        text action
        uuid target_id
    }
```

All ownership/member foreign keys cascade on deletion. Tickets/templates use
composite `(member_id,owner_id)` references. NULL member is reserved for wearer
voice. Partial unique indexes enforce one template per member/modality/model and
one wearer voice template per owner. See migration files for every timestamp/check.
