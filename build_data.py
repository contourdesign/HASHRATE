import json,csv,sys
P='data-pipeline/'
pj=json.load(open(P+'price_daily.json'))
close=pj['close']; src=pj['src']
hash_=[];fees=[]
with open(P+'network_daily.csv') as f:
    for r in csv.DictReader(f):
        hash_.append(float('%.5g'%float(r['hashrate_ths']))); fees.append(round(float(r['fees_btc_day']),3))
assert len(hash_)==len(close),(len(hash_),len(close))
out={'start':pj['start'],'end':pj['end'],'close':[float('%.6g'%c) for c in close],'src':src,'hash':hash_,'fees':fees}
open('src/data.js','w').write('const DATA='+json.dumps(out,separators=(',',':'))+';\n')
print(len(close),pj['start'],pj['end'])
