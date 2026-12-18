#include <stdio.h>
int vaektor_se3_exp_into(float,float,float,float,float,float,float*);
int vaektor_se3_log_into(float,float,float,float,float,float,float,float*);
int main(void){int op;float a[7];while(scanf("%d %f %f %f %f %f %f %f",&op,&a[0],&a[1],&a[2],&a[3],&a[4],&a[5],&a[6])==8){float out[7]={111,111,111,111,111,111,111};int st=op==0?vaektor_se3_exp_into(a[0],a[1],a[2],a[3],a[4],a[5],out):vaektor_se3_log_into(a[0],a[1],a[2],a[3],a[4],a[5],a[6],out);printf("%d",st);for(int i=0;i<7;i++)printf(" %.9g",out[i]);putchar('\n');}return 0;}
