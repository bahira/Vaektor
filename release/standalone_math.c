
#include "math.h"
static const double PI=3.14159265358979323846264338327950288;
static const double HALF_PI=1.57079632679489661923132169163975144;
static double ab(double x){return x<0?-x:x;}
double hypot(double x,double y){
 x=ab(x);y=ab(y);
 if(x<y){double t=x;x=y;y=t;}
 if(x==0)return 0;
 double z=y/x;return x*__builtin_sqrt(1+z*z);
}
static double reduce(double x){
 // Accurate enough for bounded SE(3) inputs; large-angle reduction not guaranteed.
 double k=__builtin_nearbyint(x/(2*PI));
 return x-k*(2*PI);
}
double sin(double x){
 x=reduce(x);
 if(x>HALF_PI)x=PI-x;
 else if(x< -HALF_PI)x=-PI-x;
 double term=x,sum=x,z=x*x;
 for(int n=1;n<=17;n++){term*= -z/((2*n)*(2*n+1));sum+=term;}
 return sum;
}
double cos(double x){return sin(x+HALF_PI);}
static double atan_small(double x){
 double term=x,sum=x,z=x*x;
 for(int n=1;n<=48;n++){term*= -z;sum+=term/(2*n+1);}
 return sum;
}
static double atan_pos(double x){
 if(x>1)return HALF_PI-atan_pos(1/x);
 if(x>0.41421356237309503)return PI/4+atan_small((x-1)/(x+1));
 return atan_small(x);
}
double atan2(double y,double x){
 if(x>0)return y>=0?atan_pos(y/x):-atan_pos(-y/x);
 if(x<0)return y>=0?PI-atan_pos(-y/-x):-PI+atan_pos(-y/-x);
 if(y>0)return HALF_PI;
 if(y<0)return -HALF_PI;
 return 0;
}
