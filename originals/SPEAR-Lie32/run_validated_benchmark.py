import subprocess,statistics,json,pathlib,platform
root=pathlib.Path(__file__).resolve().parent
result={"method":"30 independent process runs, each 131072 operations per mode; six modes, checksum and error counters; not a complete anti-DCE proof","platform":platform.platform(),"compilers":{}}
for cc in ('clang','gcc'):
 exe=root/f'bench_validated_{cc}'
 subprocess.run([cc,'-O3','-march=native','-std=c99','-Wall','-Wextra','-Werror',str(root/'bench_validated_fast.c'),'-lm','-o',str(exe)],check=True)
 rows={k:[] for k in ['fast_exp','validated_exp','reference_exp','fast_log','validated_log','reference_log']}
 for _ in range(30):
  out=subprocess.check_output([str(exe)],text=True)
  for line in out.splitlines():
   parts=line.split()
   if parts[0] in rows:
    assert parts[2]=='failures=0',line
    rows[parts[0]].append(float(parts[1]))
 def summary(v):
  sv=sorted(v);return {"median_ns":statistics.median(v),"p95_ns":sv[28],"variance_ns2":statistics.variance(v),"min_ns":min(v),"max_ns":max(v)}
 result['compilers'][cc]={k:summary(v) for k,v in rows.items()}
 for name in ('exp','log'):
  d=result['compilers'][cc]
  d[f'{name}_validated_overhead_ratio']=d[f'validated_{name}']['median_ns']/d[f'fast_{name}']['median_ns']
 print(cc,[(name,round(result['compilers'][cc][name]['median_ns'],3)) for name in rows])
(root/'P1-validated-fast-benchmarks.json').write_text(json.dumps(result,indent=2))
