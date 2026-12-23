import json,sys,glob,statistics as st
from collections import Counter,defaultdict
D=[json.load(open(f)) for f in sorted(glob.glob(sys.argv[1]+'/*.json'))]
med=lambda v:round(st.median(v),2) if v else None
def times(d):
    t={1:0}
    for m in d['out']:
        if m['kind']=='at': t.setdefault(m['level'],m['t']/60)
    return t
def lvl(d,t):
    l=1
    for m in d['out']:
        if m['kind']=='at' and m['t']<=t: l=max(l,m['level'])
    return l
sk=['careful','average','poor']; heroes=sorted({d['hero'] for d in D})
print('runs',len(D))
print('== final level, minutes, deaths');
for h in heroes:
    for k in sk:
        x=[d for d in D if d['hero']==h and d['skill']==k]
        if x: print(h,k,[(d['level'],round(d['minutes']),sum(m['kind']=='death' for m in d['out']),sum(m['kind']=='retreat' for m in d['out'])) for d in x],'| to 10/15:',med([times(d)[10] for d in x if 10 in times(d)]),med([times(d)[15] for d in x if 15 in times(d)]))
print('== per level: min to next | deaths/run | scrap life lost med,p90 | ttk normal, leader/magic, boss | upgrades | gold@ | drops value')
for L in range(1,20):
    row=[]
    for k in sk:
        x=[d for d in D if d['skill']==k]
        row.append((med([times(d)[L+1]-times(d)[L] for d in x if L+1 in times(d) and L in times(d)]),round(sum(lvl(d,m['t'])==L for d in x for m in d['out'] if m['kind']=='death')/max(1,sum(L in times(d) for d in x)),1)))
    sc=sorted(m['lost'] for d in D for m in d['out'] if m['kind']=='scrap' and m['hero']==L)
    tt=lambda f:med([m['s'] for d in D for m in d['out'] if m['kind']=='ttk' and m['hero']==L and f(m)])
    ups=[m for d in D for m in d['out'] if m['kind']=='upgrade' and m['hero']==L]
    n=max(1,sum(L in times(d) for d in D))
    big=sum(m['gain']>=.08 for m in ups)/n
    g=[m['gold'] for d in D for m in d['out'] if m['kind']=='at' and m['level']==L]
    w=sum(m['gold'] for d in D for m in d['out'] if m['kind']=='worth' and m['hero']==L)/n
    print(L,row,'|',med(sc),round(sc[int(len(sc)*.9)],2) if sc else None,'|',tt(lambda m:m['rank']=='normal' and not m['boss']),tt(lambda m:m['rank']!='normal'),tt(lambda m:m['boss']),'| ups %.1f big %.1f'%(len(ups)/n,big),dict((s,round(c/n,1)) for s,c in Counter(m['slot'] for m in ups).items()),'| g',med(g),round(w))
print('== deaths by foe/skill/zone');
for k,v in Counter((m['zone'],m['foe'],m['skill'],) for d in D for m in d['out'] if m['kind']=='death').most_common(16): print(v,k, dict(Counter(d['skill'] for d in D for m in d['out'] if m['kind']=='death' and (m['zone'],m['foe'],m['skill'])==k)))
print('== longest gap without upgrade per slot (levels, median) & minutes');
for s in ['weapon','head','chest','hands','legs','feet','charm','charm_1','ring','amulet']:
    gaps=[];
    for d in D:
        ls=[1]+[m['hero'] for m in d['out'] if m['kind']=='upgrade' and m['slot']==s]+[d['level']]
        if len(ls)>2: gaps.append((max(b-a for a,b in zip(ls,ls[1:])),max(zip([b-a for a,b in zip(ls,ls[1:])],ls))[1]))
    firsts=[next((m['hero'] for m in d['out'] if m['kind']=='upgrade' and m['slot']==s),None) for d in D]
    print(s,'gap',med([g[0] for g in gaps]),'from',Counter(g[1] for g in gaps).most_common(4),'first filled',Counter(firsts).most_common(5))
print('== skills', {s:(med([m['t']/60 for d in D for m in d['out'] if m['kind']=='skill' and m['skill']==s]),med([lvl(d,m['t']) for d in D for m in d['out'] if m['kind']=='skill' and m['skill']==s])) for s in {m['skill'] for d in D for m in d['out'] if m['kind']=='skill'}})
