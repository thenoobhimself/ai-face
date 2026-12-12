"""Explicit, fixture-only Supabase HTTP integration tests. No credentials persisted.

Requires authenticated CLI. Example:
python scripts/test-remote.py --cli <supabase.exe> --project-ref jzugnmjgoogfcqwvbpwe --execute
Default is a read-only preflight. Never run the local SQL suite on production.
"""
import argparse
import concurrent.futures
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

REF = 'jzugnmjgoogfcqwvbpwe'
TABLES = ['profiles', 'invitations', 'circle_members', 'consents',
          'enrollment_tickets', 'biometric_templates', 'audit_log']
parser = argparse.ArgumentParser()
parser.add_argument('--cli', required=True)
parser.add_argument('--project-ref', required=True, choices=[REF])
parser.add_argument('--execute', action='store_true')
args = parser.parse_args()
base = f'https://{REF}.supabase.co'
checks = 0


def cli_json(*cmd):
    result = subprocess.run([args.cli, *cmd], capture_output=True, text=True,
                            encoding='utf-8', timeout=90)
    if result.returncode:
        # Never echo CLI output: key commands can contain credentials.
        raise RuntimeError('Supabase CLI command failed: ' + ' '.join(cmd[:2]))
    return json.loads(result.stdout)


def sql(query, read_only=False):
    # Only fixture-specific DML and temporary test cron jobs, never schema/reset.
    handle, filename = tempfile.mkstemp(prefix='faceconnect-query-', suffix='.sql')
    try:
        with os.fdopen(handle, 'w', encoding='utf-8') as file:
            file.write(query)
        flags = ['--read-only'] if read_only else ['--yes']
        result = cli_json('db', 'query', '--remote=' + REF, '--file', filename, *flags)
        return result.get('rows', [])
    finally:
        Path(filename).unlink(missing_ok=True)


keys = cli_json('projects', 'api-keys', '--remote=' + REF, '--reveal', '--output', 'json')
if isinstance(keys, dict):
    keys = keys.get('api_keys', keys.get('keys', []))
anon = next((k.get('api_key') for k in keys if k.get('name') == 'anon'), None)
service = next((k.get('api_key') for k in keys if k.get('name') == 'service_role'), None)
if not anon or not service:
    raise RuntimeError('Legacy anon/service_role credentials unavailable; no secret printed')


def request(path, method='GET', body=None, token=None, admin=False):
    key = service if admin else anon
    headers = {'apikey': key, 'Authorization': 'Bearer ' + (token or key),
               'Content-Type': 'application/json', 'Prefer': 'return=representation'}
    req = urllib.request.Request(base + path, method=method, headers=headers,
                                 data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=35) as response:
            content = response.read()
            return response.status, json.loads(content) if content else None
    except urllib.error.HTTPError as error:
        content = error.read()
        try:
            data = json.loads(content)
        except (ValueError, UnicodeDecodeError):
            data = None
        return error.code, data


def ok(condition, label):
    global checks
    if not condition:
        raise AssertionError(label)
    checks += 1
    print(f'PASS {checks}: {label}', flush=True)


def success(result, label):
    status, data = result
    ok(200 <= status < 300, label + f' (HTTP {status})')
    return data


def denied(result, label):
    status, _ = result
    ok(status in (400, 401, 403, 404), label + f' (HTTP {status})')


def rpc(name, params=None, token=None, admin=False):
    return request('/rest/v1/rpc/' + name, 'POST', params or {}, token, admin)


def table(name, query='select=id', token=None, admin=False):
    return request('/rest/v1/' + name + '?' + query, token=token, admin=admin)


def fixture_counts(owners):
    ids = ','.join("'" + str(uuid.UUID(o)) + "'" for o in owners)
    parts = []
    for table_name in TABLES:
        where = ('id' if table_name == 'profiles' else 'owner_id') + f' in ({ids})'
        if table_name == 'consents':
            where = f'member_id in (select id from public.circle_members where owner_id in ({ids}))'
        parts.append(f"'{table_name}',(select count(*) from public.{table_name} where {where})")
    parts.append(f"'auth_users',(select count(*) from auth.users where id in ({ids}))")
    return sql('select jsonb_build_object(' + ','.join(parts) + ') as counts', True)[0]['counts']


success(request('/auth/v1/health'), 'Auth health endpoint')
history = subprocess.run(['git', 'log', '--all', '-p', '--format='], capture_output=True,
                         text=True, encoding='utf-8', errors='replace', check=True).stdout
pending = subprocess.run(['git', 'diff', 'HEAD'], capture_output=True,
                         text=True, encoding='utf-8', errors='replace', check=True).stdout
ok(all(key not in history + pending for key in (service, anon)), 'Actual project API keys absent from Git history and pending diff')
print('Credentials loaded in memory only; project reference locked to ' + REF, flush=True)
if not args.execute:
    print('Read-only preflight complete; no fixtures created.')
    raise SystemExit(0)

users = []
owners = []
jobname = 'faceconnect-test-' + uuid.uuid4().hex
jobid = None
try:
    for index in range(2):
        email = f'fc-review-{uuid.uuid4().hex}@example.invalid'
        password = secrets.token_urlsafe(32)
        user = success(request('/auth/v1/admin/users', 'POST', {
            'email': email, 'password': password, 'email_confirm': True,
            'user_metadata': {'fixture': 'faceconnect-security-review'},
        }, admin=True), f'Create fictitious Auth user {index + 1} without sending email')
        users.append(user['id'])
        login = success(request('/auth/v1/token?grant_type=password', 'POST', {
            'email': email, 'password': password,
        }), f'Real password login {index + 1}')
        owners.append({'id': user['id'], 'token': login['access_token']})
    a, b = owners
    for owner in owners:
        profile = success(table('profiles', 'select=id,display_name', owner['token']), 'Signup trigger creates own profile')
        ok(len(profile) == 1 and profile[0]['id'] == owner['id'], 'JWT RLS exposes own profile only')
    for name in TABLES:
        denied(table(name), 'Anon cannot read ' + name)
    denied(table('biometric_templates', 'select=embedding_enc', a['token']), 'Owner cannot read encrypted embedding column')
    denied(table('invitations', 'select=token_hash', a['token']), 'Owner cannot read invitation hash')
    denied(table('consents', 'select=revoke_token_hash', a['token']), 'Owner cannot read revocation hash')
    denied(table('enrollment_tickets', token=a['token']), 'Owner cannot read ticket table')
    denied(request('/rest/v1/circle_members', 'POST', {
        'owner_id': a['id'], 'display_name': 'Forbidden bypass', 'status': 'active',
    }, a['token']), 'Owner cannot create a member without consent')
    for name, params in [
        ('create_invitation', {}), ('create_wearer_ticket', {}), ('delete_my_account', {}),
        ('revoke_member', {'member_id': str(uuid.uuid4())}),
        ('validate_enrollment_ticket', {'ticket': 'A' * 43}),
        ('get_circle_templates', {'owner_id': a['id'], 'modality': 'face'}),
    ]:
        denied(rpc(name, params), 'Anon denied privileged RPC ' + name)
    denied(rpc('validate_enrollment_ticket', {'ticket': 'A' * 43}, a['token']), 'Owner denied server ticket RPC')
    denied(rpc('get_circle_templates', {'owner_id': b['id'], 'modality': 'face'}, a['token']), 'Owner denied server circle RPC')

    invitation = success(rpc('create_invitation', token=a['token']), 'Owner creates invitation')
    ok(len(invitation['token']) == 43, 'Invitation has 256-bit base64url format')
    summary = success(rpc('get_invitation', {'token': invitation['token']}), 'Guest reads invitation summary')
    ok(summary['valid'] is True and set(summary) == {'valid', 'owner_display_name', 'expires_at'}, 'Summary contains minimal fields')
    acceptance = {'token': invitation['token'], 'display_name': 'Synthetic guest', 'relationship': 'Test',
                  'consent_version': '2026-12-12.v1', 'allow_face': True, 'allow_voice': False}
    denied(rpc('accept_invitation', {**acceptance, 'allow_face': False}), 'Cannot accept without any consent')
    denied(rpc('accept_invitation', {**acceptance, 'consent_version': 'unsupported'}), 'Unsupported consent text version rejected')
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        race = list(pool.map(lambda _: rpc('accept_invitation', acceptance), range(2)))
    ok(sum(200 <= s < 300 for s, _ in race) == 1, 'Concurrent invitation acceptance succeeds once')
    guest = next(d for s, d in race if 200 <= s < 300)
    ok('face_ticket' in guest and 'voice_ticket' not in guest and 'revoke_token' in guest, 'Only consented tickets returned')
    member = guest['member_id']
    own_member = success(table('circle_members', f'select=id,status&id=eq.{member}', a['token']), 'Owner reads consented member')
    ok(own_member[0]['status'] == 'pending', 'New member starts pending')
    for name, cols in [('circle_members', 'id'), ('consents', 'id,member_id'), ('invitations', 'id'), ('audit_log', 'id')]:
        hidden = success(table(name, f'select={cols}', b['token']), 'Other owner request ' + name)
        ok(hidden == [], 'Other owner cannot read ' + name)
    hidden = success(request(f'/rest/v1/circle_members?id=eq.{member}', 'PATCH', {'display_name': 'Intruder'}, b['token']), 'Other owner update request')
    ok(hidden == [], 'Other owner cannot update member')
    denied(request(f'/rest/v1/circle_members?id=eq.{member}', 'PATCH', {'status': 'active'}, a['token']), 'Owner cannot bypass enrollment status')
    denied(request(f'/rest/v1/consents?member_id=eq.{member}', 'PATCH', {'allow_voice': True}, a['token']), 'Owner cannot forge voice consent')
    denied(rpc('revoke_member', {'member_id': member}, b['token']), 'Other owner cannot revoke member')

    template = {'owner_id': a['id'], 'member_id': member, 'is_wearer': False, 'modality': 'face',
                'model': 'SYNTHETIC-REVIEW', 'dim': 512, 'embedding_enc': '\\x' + secrets.token_hex(64), 'quality': {}}
    denied(rpc('save_template', template, a['token']), 'Owner cannot call template writer')
    denied(rpc('save_template', template), 'Anon cannot call template writer')
    denied(rpc('save_template', template, admin=True), 'Cannot save before ticket validation')
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        race = list(pool.map(lambda _: rpc('validate_enrollment_ticket', {'ticket': guest['face_ticket']}, admin=True), range(2)))
    ok(sum(200 <= s < 300 for s, _ in race) == 1, 'Concurrent ticket validation succeeds once')
    denied(rpc('save_template', {**template, 'modality': 'voice', 'dim': 192}, admin=True), 'Unconsented modality denied')
    denied(rpc('save_template', {**template, 'owner_id': b['id']}, admin=True), 'Cross-owner template association denied')
    denied(rpc('save_template', {**template, 'dim': 1}, admin=True), 'Invalid embedding dimension rejected')
    denied(rpc('save_template', {**template, 'embedding_enc': '\\x00'}, admin=True), 'Undersized binary rejected')
    success(rpc('save_template', template, admin=True), 'Save synthetic encrypted-template placeholder')
    denied(rpc('save_template', template, admin=True), 'Ticket cannot authorize a second save')
    metadata = success(table('biometric_templates', 'select=id,member_id,modality,model,dim', a['token']), 'Owner can read template metadata')
    ok(len(metadata) == 1, 'One template stored')
    hidden = success(table('biometric_templates', 'select=id', b['token']), 'Other owner template request')
    ok(hidden == [], 'Other owner cannot read templates')
    loaded = success(rpc('get_circle_templates', {'owner_id': a['id'], 'modality': 'face'}, admin=True), 'Server reads consented circle')
    ok(len(loaded) == 1 and loaded[0]['embedding_enc'] == template['embedding_enc'], 'PostgREST bytea roundtrip succeeds')
    success(rpc('revoke_consent', {'revoke_token': guest['revoke_token']}), 'Guest revokes consent')
    success(rpc('revoke_consent', {'revoke_token': guest['revoke_token']}), 'Revocation repeat is safe')
    empty = success(rpc('get_circle_templates', {'owner_id': a['id'], 'modality': 'face'}, admin=True), 'Server reload after revocation')
    ok(empty == [], 'Revocation immediately excludes templates')
    for name in ['biometric_templates', 'enrollment_tickets']:
        rows = success(table(name, f'select=id&owner_id=eq.{a["id"]}', admin=True), 'Check revoked ' + name)
        ok(rows == [], 'Revocation deleted ' + name)
    denied(rpc('save_template', template, admin=True), 'Revocation prevents late save')

    # Expire only our own fixtures, then test the public API behavior.
    expired = success(rpc('create_invitation', token=a['token']), 'Create expiry fixture')
    sql(f"update public.invitations set expires_at=now()-interval '1 minute' where owner_id='{a['id']}' and used_at is null;")
    result = success(rpc('get_invitation', {'token': expired['token']}), 'Expired invitation summary request')
    ok(result == {'valid': False}, 'Expired invitation hidden')
    denied(rpc('accept_invitation', {**acceptance, 'token': expired['token']}), 'Expired invitation cannot be consumed')
    expired_ticket = success(rpc('create_wearer_ticket', token=a['token']), 'Create expiring wearer ticket')
    sql(f"update public.enrollment_tickets set expires_at=now()-interval '1 minute' where owner_id='{a['id']}';")
    denied(rpc('validate_enrollment_ticket', {'ticket': expired_ticket['ticket']}, admin=True), 'Expired ticket rejected')

    # Real pg_cron worker, without executing global cleanup against unrelated data.
    # Both fixture changes and a cleanup call live in a PL/pgSQL subtransaction
    # deliberately rolled back. The audit marker survives to prove the assertions ran.
    rows = sql(f"""select cron.schedule('{jobname}','5 seconds',$job$
do $body$ begin
 begin
  if not exists(select 1 from public.invitations where owner_id='{a['id']}' and expires_at<now()) then raise exception 'missing_expired_fixture'; end if;
  perform private.cleanup();
  if exists(select 1 from public.invitations where owner_id='{a['id']}' and expires_at<now()) then raise exception 'cleanup_failed'; end if;
  if exists(select 1 from public.enrollment_tickets where owner_id='{a['id']}' and expires_at<now()) then raise exception 'ticket_cleanup_failed'; end if;
  raise exception using errcode='ZC001',message='rollback_cleanup_probe';
 exception when sqlstate 'ZC001' then null;
 end;
 insert into public.audit_log(owner_id,actor,action) values('{a['id']}','ai_server','cron_probe_passed');
end $body$;
$job$) as jobid""")
    jobid = rows[0]['jobid']
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        markers = success(table('audit_log', f'select=id&owner_id=eq.{a["id"]}&action=eq.cron_probe_passed', admin=True), 'Read cron probe marker')
        if markers:
            break
        time.sleep(5)
    ok(bool(markers), 'Real pg_cron worker executed cleanup assertions successfully')
    details = sql(f"select status from cron.job_run_details where jobid={int(jobid)} order by runid desc limit 1", True)
    ok(bool(details) and details[0]['status'] == 'succeeded', 'pg_cron records a successful execution')
    sql(f"select cron.unschedule({int(jobid)}); delete from cron.job_run_details where jobid={int(jobid)};")
    jobid = None

    # Wearer enrollment and owner revocation paths.
    wearer = success(rpc('create_wearer_ticket', token=a['token']), 'Create wearer voice ticket')
    success(rpc('validate_enrollment_ticket', {'ticket': wearer['ticket']}, admin=True), 'Validate wearer voice ticket')
    success(rpc('save_template', {**template, 'member_id': None, 'is_wearer': True, 'modality': 'voice', 'dim': 192}, admin=True), 'Save synthetic wearer voice')
    fresh = success(rpc('create_invitation', token=a['token']), 'Create owner-revocation fixture')
    second = success(rpc('accept_invitation', {**acceptance, 'token': fresh['token'], 'allow_voice': True}), 'Accept both modalities')
    success(rpc('validate_enrollment_ticket', {'ticket': second['face_ticket']}, admin=True), 'Validate second member face ticket')
    success(rpc('save_template', {**template, 'member_id': second['member_id']}, admin=True), 'Enroll second synthetic member')
    success(rpc('revoke_member', {'member_id': second['member_id']}, a['token']), 'Owner revokes own member')
    rows = success(table('biometric_templates', f'select=id&member_id=eq.{second["member_id"]}', admin=True), 'Check owner revocation deletion')
    ok(rows == [], 'Owner revocation deletes member templates')
    success(rpc('delete_my_account', token=a['token']), 'Real account-deletion RPC')
    counts = fixture_counts([a['id']])
    ok(all(value == 0 for value in counts.values()), 'Account deletion removes Auth and all seven tables')
    # An unexpired JWT may still be cryptographically valid after deletion, but
    # RLS and missing profile/FKs must stop any access or recreated invitation.
    rows = success(table('profiles', 'select=id', a['token']), 'Deleted account JWT data request')
    ok(rows == [], 'Deleted account has no visible profile')
    status, error = rpc('create_invitation', token=a['token'])
    ok(status in (400, 401, 403) or (status == 409 and error.get('code') == '23503'),
       'Deleted account cannot recreate invitations (including FK denial HTTP 409)')
    ok(all(value == 0 for value in fixture_counts([a['id']]).values()), 'Deleted-account request leaves no orphaned rows')
finally:
    cleanup_errors = []
    if jobid is not None:
        try:
            sql(f"select cron.unschedule({int(jobid)}); delete from cron.job_run_details where jobid={int(jobid)};")
        except Exception:
            cleanup_errors.append('temporary cron job')
    for user_id in users:
        status, _ = request('/auth/v1/admin/users/' + user_id, 'DELETE', {}, admin=True)
        if status not in (200, 204, 404):
            cleanup_errors.append('Auth fixture ' + user_id)
    if users:
        counts = fixture_counts(users)
        ok(all(value == 0 for value in counts.values()), 'Final fixture cleanup: zero rows in Auth and seven tables')
    if cleanup_errors:
        raise RuntimeError('Cleanup needs attention: ' + ', '.join(cleanup_errors))
print(f'PASS: {checks} real Supabase API assertions; all fixtures removed.', flush=True)
