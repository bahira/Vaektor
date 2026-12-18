#include "spear_lie32_checked.h"
#include <assert.h>
#include <stdio.h>
int main(void){assert(spear_lie32_validate_vec((spear_lie32_vec3){0,0,0})==SPEAR_LIE32_OK);assert(spear_lie32_validate_vec((spear_lie32_vec3){10,0,0})==SPEAR_LIE32_OUT_OF_DOMAIN);assert(spear_lie32_validate_vec((spear_lie32_vec3){NAN,0,0})==SPEAR_LIE32_NONFINITE);assert(spear_lie32_validate_quat((spear_lie32_quat){1,0,0,0})==SPEAR_LIE32_OK);assert(spear_lie32_validate_quat((spear_lie32_quat){2,0,0,0})==SPEAR_LIE32_NONUNIT);puts("CHECKED API TESTS PASSED");return 0;}
