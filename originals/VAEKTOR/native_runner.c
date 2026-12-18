#include <stdio.h>
#include <stdlib.h>
int vaektor_se3_exp(float,float,float,float,float,float);
int vaektor_se3_log(float,float,float,float,float,float,float);
float spear_result(int);
int main(void){int op;float a[7];while(scanf("%d %f %f %f %f %f %f %f",&op,&a[0],&a[1],&a[2],&a[3],&a[4],&a[5],&a[6])==8){vaektor_se3_exp(0,0,0,0,0,0);int st=op==0?vaektor_se3_exp(a[0],a[1],a[2],a[3],a[4],a[5]):vaektor_se3_log(a[0],a[1],a[2],a[3],a[4],a[5],a[6]);printf("%d",st);for(int i=0;i<7;i++)printf(" %.9g",spear_result(i));putchar('\n');}return 0;}
