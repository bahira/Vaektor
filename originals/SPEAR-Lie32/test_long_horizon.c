#include <stdio.h>
#include <math.h>
#include <stdint.h>
#include "spear_lie32_se3.h"
typedef struct {double w,x,y,z;} dq;
typedef struct {double x,y,z;} dv;
static dq dmul(dq a,dq b){return (dq){a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z,a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w};}
static spear_quat fmul(spear_quat a,spear_quat b){return (spear_quat){a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z,a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w};}
static double normq(dq q){return sqrt(q.w*q.w+q.x*q.x+q.y*q.y+q.z*q.z);}
static double fnormq(spear_quat q){return sqrt((double)q.w*q.w+(double)q.x*q.x+(double)q.y*q.y+(double)q.z*q.z);}
static void normalize(spear_quat *q){float n=sqrtf(q->w*q->w+q->x*q->x+q->y*q->y+q->z*q->z);q->w/=n;q->x/=n;q->y/=n;q->z/=n;}
static dv rotate(dq q,dv v){dv u={q.x,q.y,q.z};dv c={u.y*v.z-u.z*v.y,u.z*v.x-u.x*v.z,u.x*v.y-u.y*v.x};dv cc={u.y*c.z-u.z*c.y,u.z*c.x-u.x*c.z,u.x*c.y-u.y*c.x};return (dv){v.x+2*(q.w*c.x+cc.x),v.y+2*(q.w*c.y+cc.y),v.z+2*(q.w*c.z+cc.z)};}
static spear_vec3 frotate(spear_quat q,spear_vec3 v){spear_vec3 u={q.x,q.y,q.z};spear_vec3 c=spear_se3_cross(u,v),cc=spear_se3_cross(u,c);return (spear_vec3){v.x+2*(q.w*c.x+cc.x),v.y+2*(q.w*c.y+cc.y),v.z+2*(q.w*c.z+cc.z)};}
int main(void){const int N=100000;const double dt=.001;const double omega[3]={.13,-.21,.07};const double theta=dt*sqrt(omega[0]*omega[0]+omega[1]*omega[1]+omega[2]*omega[2]);const double k=sin(theta/2)/(theta/dt);dq dqstep={cos(theta/2),k*omega[0],k*omega[1],k*omega[2]};spear_vec3 p={(float)(dt*omega[0]),(float)(dt*omega[1]),(float)(dt*omega[2])};spear_quat fqstep; if(spear_exp(p,&fqstep)!=SPEAR_OK)return 2;
for(int renorm=0;renorm<=1;renorm++)for(int sc=0;sc<4;sc++){
 double scale=(sc==0?1.0:sc==1?1e3:sc==2?1e6:1e9);
 dq qr={1,0,0,0};spear_quat qf={1,0,0,0};dv tr={0,0,0};spear_vec3 tf={0,0,0};dv vel={.8*dt*scale,-.3*dt*scale,.5*dt*scale};spear_vec3 vf={(float)vel.x,(float)vel.y,(float)vel.z};double peakdrift=0,peakpos=0;
 for(int i=0;i<N;i++){
  dv rd=rotate(qr,vel);spear_vec3 rf=frotate(qf,vf);
  tr.x+=rd.x;tr.y+=rd.y;tr.z+=rd.z;
  tf.x+=rf.x;tf.y+=rf.y;tf.z+=rf.z;
  qr=dmul(qr,dqstep);qf=fmul(qf,fqstep);
  if(renorm && (i%32==31))normalize(&qf);
  double drift=fabs(fnormq(qf)-1);if(drift>peakdrift)peakdrift=drift;
  double pos=hypot(hypot((double)tf.x-tr.x,(double)tf.y-tr.y),(double)tf.z-tr.z);if(pos>peakpos)peakpos=pos;
 }
 double nd=normq(qr);double finalpos=hypot(hypot((double)tf.x-tr.x,(double)tf.y-tr.y),(double)tf.z-tr.z);
 double refdist=hypot(hypot(tr.x,tr.y),tr.z);
 printf("renorm=%d scale=%.0e steps=%d norm_drift=%.9g max_norm_drift=%.9g pos_error=%.9g rel_pos_error=%.9g peak_pos_error=%.9g ref_q_norm=%.12g\n",renorm,scale,N,fabs(fnormq(qf)-1),peakdrift,finalpos,finalpos/fmax(refdist,1),peakpos,nd);
 }
 return 0;}
