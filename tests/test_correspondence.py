import sqlite3
from pathlib import Path

db = sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
db.executescript((Path(__file__).resolve().parents[1]/'backend'/'migrations'/'0001_correspondence.sql').read_text())
passed=[]
def check(label, condition):
    assert condition, label
    passed.append(label)
def reject(label, sql, params=()):
    try: db.execute(sql, params)
    except sqlite3.IntegrityError: passed.append(label)
    else: raise AssertionError(label)
def msg(mid, permission='private', name=None, sender='reader'):
    db.execute('INSERT INTO messages(id,conversation_id,sender,body,permission,chosen_name) VALUES (?,\'c\',?,\'Private original\',?,?)',(mid,sender,permission,name))
def publish(mid, mode, slug=None):
    db.execute('INSERT INTO publications(slug,message_id,mode,public_title,public_body) VALUES (?,?,?,?,?)',(slug or mid,mid,mode,'Curated title','Curated public copy'))
def denied(mid, mode):
    try: publish(mid,mode)
    except sqlite3.IntegrityError: passed.append(f'deny {mid} as {mode}')
    else: raise AssertionError(mid)
def visible(slug): return db.execute('SELECT * FROM public_correspondence WHERE slug=?',(slug,)).fetchone()
db.execute("INSERT INTO readers(id,contact_email) VALUES ('r','private@example.invalid')")
db.execute("INSERT INTO conversations(id,reader_id,source_path) VALUES ('c','r','/example.html')")
db.execute("INSERT INTO messages(id,conversation_id,sender,body) VALUES ('default','c','reader','private')")
check('default private',db.execute("SELECT permission FROM messages WHERE id='default'").fetchone()==('private',))
msg('anon','anonymous','Secret Name');msg('named','attributed','Chosen Name');msg('owner',sender='owner')
for mid,mode in [('default','anonymous'),('default','attributed'),('anon','attributed'),('named','anonymous'),('owner','anonymous')]: denied(mid,mode)
reject('attribution requires name',"INSERT INTO messages(id,conversation_id,sender,body,permission) VALUES ('bad','c','reader','text','attributed')")
check('nothing public until approved',db.execute('SELECT count(*) FROM public_correspondence').fetchone()==(0,))
publish('anon','anonymous');publish('named','attributed')
check('anonymous projection',visible('anon')[5]=='Anonymous reader' and 'Secret Name' not in repr(visible('anon')))
check('attributed projection',visible('named')[5]=='Chosen Name')
check('curated copy not original',visible('named')[2]=='Curated public copy' and 'Private original' not in repr(visible('named')))
check('private fields excluded',set(x[0] for x in db.execute('SELECT * FROM public_correspondence').description)=={'slug','public_title','public_body','owner_response','published_at','attribution','kind','source_path'})
reject('mode change blocked',"UPDATE publications SET mode='attributed' WHERE slug='anon'")
reject('message reassignment blocked',"UPDATE publications SET message_id='default' WHERE slug='anon'")
db.execute("UPDATE messages SET permission='private' WHERE id='anon'");check('consent revocation removes publication',visible('anon') is None);denied('anon','anonymous')
db.execute("UPDATE messages SET chosen_name='New Name' WHERE id='named'");check('name change removes publication',visible('named') is None)
publish('named','attributed');db.execute("UPDATE messages SET withdrawn_at=CURRENT_TIMESTAMP WHERE id='named'");check('withdrawal removes publication',visible('named') is None);denied('named','attributed')
msg('edit','anonymous');publish('edit','anonymous');db.execute("UPDATE messages SET body='Revised' WHERE id='edit'");check('edit requires fresh moderation',visible('edit') is None)
publish('edit','anonymous');db.execute("DELETE FROM messages WHERE id='edit'");check('message deletion cascades',visible('edit') is None)
reject('foreign key enforced',"INSERT INTO conversations(id,reader_id,source_path) VALUES ('bad','missing','/')")
reject('private query in source rejected',"INSERT INTO conversations(id,reader_id,source_path) VALUES ('bad','r','/page?token=private')")
reject('raw short token rejected',"INSERT INTO guest_access(token_digest,conversation_id,expires_at) VALUES ('secret','c','2099-01-01')")
msg('last','anonymous');publish('last','anonymous');db.execute("DELETE FROM readers WHERE id='r'");check('reader deletion cascades',visible('last') is None and db.execute('SELECT count(*) FROM messages').fetchone()==(0,))
for label in passed: print('PASS',label)
print(len(passed),'checks passed')
