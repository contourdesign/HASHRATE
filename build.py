t=open('template.html').read()
for k,f in [('CSS','src/style.css'),('DATA','src/data.js'),('SIM','src/sim.js'),('COSM','src/cosmetics.js'),('CITY','src/city.js'),('WORLD','src/world.js'),('UI','src/ui.js')]:
    t=t.replace('/*%s*/'%k,open(f).read().replace('</script>','<\\/script>'))
open('dist/btc-miner-iso.html','w').write(t)
print(len(t))
