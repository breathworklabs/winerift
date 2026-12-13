"""Copy inert data files to a new, flat staging area. No archive path is extracted."""
import hashlib
import json
import os
import re
import stat
import sys
import zipfile
import resource

resource.setrlimit(resource.RLIMIT_AS, (512*1024**2,)*2)
source, dest = sys.argv[1:]
allowed = set('dds png jpg jpeg tga bmp webp ktx ktx2 ogg wav flac mp3 mp4 webm pak ucas utoc uasset uexp ubulk locres txt csv'.split())
names = set()
files = []
total = 0
count = 0

def check(name):
    global count
    count += 1
    if count > 10000 or len(name)>512 or len(name.split('/'))>32:
        raise ValueError('limit')
    for part in name.split('/'):
        if (not part or part[0]=='.' or part.endswith((' ','.')) or
            re.search(r'[\\:*?"<>|\x00-\x1f]',part) or
            re.match(r'^(con|aux|prn|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)',part,re.I)):
            raise ValueError('path')
    if name.casefold() in names:
        raise ValueError('duplicate')
    names.add(name.casefold())

def copy(name, stream, size):
    global total
    if name.split('.')[-1].lower() not in allowed or '.' not in name.split('/')[-1]:
        raise ValueError('type: '+name[:120])
    if size+total>2*1024**3:
        raise ValueError('limit')
    digest=hashlib.sha256()
    written=0
    with open(os.path.join(dest,str(len(files))),'xb') as out:
        while chunk:=stream.read(1024**2):
            if not written and chunk.startswith((b'MZ',b'\x7fELF',b'#!')):
                raise ValueError('code')
            total+=len(chunk)
            written+=len(chunk)
            if total>2*1024**3 or written>size:
                raise ValueError('limit')
            digest.update(chunk)
            out.write(chunk)
    if written!=size:
        raise ValueError('size')
    files.append(dict(name=name,size=size,sha=digest.hexdigest()))

def walk(fd, prefix):
    for item in os.scandir(fd):
        name=prefix+item.name
        check(name)
        mode=item.stat(follow_symlinks=False).st_mode
        if stat.S_ISDIR(mode):
            child=os.open(item.name,os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
            try: walk(child,name+'/')
            finally: os.close(child)
        elif stat.S_ISREG(mode):
            with os.fdopen(os.open(item.name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd),'rb') as stream:
                info=os.fstat(stream.fileno())
                if not stat.S_ISREG(info.st_mode): raise ValueError('special')
                copy(name,stream,info.st_size)
        else: raise ValueError('link')

try:
    info=os.lstat(source)
    if stat.S_ISDIR(info.st_mode):
        fd=os.open(source,os.O_DIRECTORY|os.O_NOFOLLOW)
        try: walk(fd,'')
        finally: os.close(fd)
    elif stat.S_ISREG(info.st_mode) and source.lower().endswith('.zip'):
        with os.fdopen(os.open(source,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as z, zipfile.ZipFile(z) as archive:
            for entry in archive.infolist():
                name=entry.filename.removesuffix('/')
                check(name)
                if entry.orig_filename!=entry.filename or entry.flag_bits&1 or stat.S_IFMT(entry.external_attr>>16) not in (0,stat.S_IFDIR if entry.is_dir() else stat.S_IFREG):
                    raise ValueError('link')
                if not entry.is_dir():
                    with archive.open(entry) as stream: copy(name,stream,entry.file_size)
    else: raise ValueError('source')
    if not files: raise ValueError('empty')
    print(json.dumps(files,ensure_ascii=False))
except Exception as error:
    print(str(error)[:180],file=sys.stderr)
    sys.exit(1)
