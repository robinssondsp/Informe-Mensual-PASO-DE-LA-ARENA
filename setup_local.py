import getpass, hashlib, secrets, pathlib

def hash_password(password):
    salt=secrets.token_hex(16)
    return salt+':'+hashlib.pbkdf2_hmac('sha256', password.encode(),salt.encode(),600000).hex()

if __name__=='__main__':
    path=pathlib.Path('.env')
    if not path.exists():
        pw=getpass.getpass('Clave local para Vendedor (no se muestra): ')
        if len(pw)<10 or getpass.getpass('Repetir clave: ')!=pw:raise SystemExit('Se requieren 10 caracteres o más y ambas claves iguales.')
        with path.open('x') as f:f.write('PASSWORD_HASH='+hash_password(pw)+'\nSECRET_KEY='+secrets.token_hex(32)+'\n')
