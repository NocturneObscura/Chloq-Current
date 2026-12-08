import hashlib, pathlib, struct, sys
PE_SHA='86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6'
FUSE=b'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'
class Pe:
    def __init__(self,path):
        self.data=bytearray(pathlib.Path(path).read_bytes())
        u16=self.u16; u32=self.u32
        off=u32(0x3c)
        assert self.data[:2]==b'MZ' and self.data[off:off+4]==b'PE\x00\x00' and u16(off+4)==0x8664 and u16(off+24)==0x20b
        self.opt=off+24
        self.directory=self.opt+112
        assert u32(self.opt+108)>=5
        self.sections=[]
        s=self.opt+u16(off+20)
        for i in range(u16(off+6)):
            at=s+i*40
            self.sections.append((u32(at+12),u32(at+20),u32(at+16)))
    def u16(self,o): return struct.unpack_from('<H',self.data,o)[0]
    def u32(self,o): return struct.unpack_from('<I',self.data,o)[0]
    def rva(self,rva,size):
        found=[raw+rva-base for base,raw,bound in self.sections if base<=rva and rva+size<=base+bound]
        assert len(found)==1 and found[0]+size<=len(self.data)
        return found[0]
    def cert(self): return self.u32(self.directory+32),self.u32(self.directory+36)
    def resource(self):
        size=self.u32(self.directory+20)
        root=self.rva(self.u32(self.directory+16),size)
        def entries(relative):
            assert relative+16<=size
            o=root+relative
            count=self.u16(o+12)+self.u16(o+14)
            assert count<=128 and relative+16+count*8<=size
            out={}
            for j in range(count):
                e=o+16+j*8
                key=self.u32(e)
                if key>>31:
                    rel=key&0x7fffffff; assert rel+2<=size
                    n=self.u16(root+rel); assert rel+2+n*2<=size
                    key=self.data[root+rel+2:root+rel+2+n*2].decode('utf-16-le')
                assert key not in out
                out[key]=self.u32(e+4)
            return out
        type_entry=entries(0)[10]; assert type_entry>>31
        named_entry=entries(type_entry&0x7fffffff)['NODE_SEA_BLOB']; assert named_entry>>31
        langs=entries(named_entry&0x7fffffff); assert len(langs)==1
        leaf=next(iter(langs.values())); assert not leaf>>31 and leaf+16<=size
        rva=self.u32(root+leaf); count=self.u32(root+leaf+4); offset=self.rva(rva,count)
        return self.data[offset:offset+count]
mode,infile,target=sys.argv[1:]
pe=Pe(infile)
if mode=='unsigned-copy':
    assert hashlib.sha256(pe.data).hexdigest()==PE_SHA
    start,n=pe.cert()
    assert start%8==0 and n>=8 and start+n==len(pe.data)
    assert max(raw+size for _,raw,size in pe.sections)<=start
    assert pe.u16(start+4)==0x200 and pe.u16(start+6)==2
    assert pe.data.count(FUSE+b':0')==1 and pe.data.count(FUSE+b':1')==0
    struct.pack_into('<II',pe.data,pe.directory+32,0,0)
    struct.pack_into('<I',pe.data,pe.opt+64,0)
    with open(target,'xb') as fp: fp.write(pe.data[:start])
elif mode=='verify-injected':
    assert pe.cert()==(0,0)
    assert pe.data.count(FUSE+b':0')==0 and pe.data.count(FUSE+b':1')==1
    blob=pathlib.Path(target).read_bytes()
    res=pe.resource()
    assert res==blob
    print('PE32+ x64, unsigned, Node SEA fuse enabled, named resource bytes:',len(res),hashlib.sha256(res).hexdigest())
else: raise RuntimeError('unknown mode')
