import subprocess,statistics,json,platform,re,os,datetime
from pathlib import Path
p=Path(__file__).parent
results={"date_utc":datetime.datetime.now(datetime.timezone.utc).isoformat(),"platform":platform.platform(),"note":"30 independent process runs per compiler; 1024x5000 operations per measured kernel; no WASM parity established","compilers":{}}
for compiler in ('clang','gcc'):
    ver=subprocess.check_output([compiler,'--version'],text=True).splitlines()[0]
    binary=p/('bench_'+compiler)
    cmd=[compiler,'-O3','-march=native','-fno-math-errno','-ffp-contract=fast','-std=c99','-Wall','-Wextra','-Werror',str(p/'spear_lie32_test_suite.c'),'-lm','-o',str(binary)]
    subprocess.run(cmd,check=True)
    rows={k:[] for k in ('Log','Exp','Jl_inv_D')}; checks=[]
    for run in range(30):
        output=subprocess.check_output([str(binary)],text=True)
        if 'ACCURACY PASS' not in output: raise RuntimeError(output)
        for line in output.splitlines():
            m=re.match(r'(Log|Exp|Jl_inv_D) SPEAR ([\d.]+) ns/op STD ([\d.]+) ns/op SPEEDUP ([\d.]+)x',line)
            if m: rows[m[1]].append({'spear_ns':float(m[2]),'reference_ns':float(m[3]),'speedup':float(m[4])})
            if line.startswith('checksum '): checks.append(float(line.split()[1]))
    def stat(vals):
        a=sorted(vals);return {'median':statistics.median(a),'p95_nearest_rank':a[28],'variance_sample':statistics.variance(a),'min':a[0],'max':a[-1]}
    results['compilers'][compiler]={'version':ver,'build_command':' '.join(cmd),'checksum_range':[min(checks),max(checks)],'operators':{k:{metric:stat([v[metric] for v in vals]) for metric in ('spear_ns','reference_ns','speedup')} for k,vals in rows.items()}}
(p/'P0-statistical-benchmarks.json').write_text(json.dumps(results,indent=2))
print(json.dumps({c:{k:{'speedup_median':v['speedup']['median'],'spear_ns_median':v['spear_ns']['median']} for k,v in d['operators'].items()} for c,d in results['compilers'].items()},indent=2))
