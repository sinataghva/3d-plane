// Bake an equirectangular cloud deck. Integrate view extinction and short
// secondary rays towards the sun in a periodic, turbulent density field.
#include <cmath>
#include <cstdio>
#include <thread>
#include <random>
#include <algorithm>
using namespace std;
struct Vec {
 float x,y,z;
 Vec operator+(Vec b)const{return {x+b.x,y+b.y,z+b.z};}
 Vec operator*(float s)const{return {x*s,y*s,z*s};}
};
float lut[128*128*128];
float mix(float a,float b,float t){return a+(b-a)*t;}
float sat(float v){return min(1.f,max(0.f,v));}
float smooth(float v){return v*v*(3-2*v);}
float noise(Vec p){
 int i=floorf(p.x),j=floorf(p.y),k=floorf(p.z);
 float x=smooth(p.x-i),y=smooth(p.y-j),z=smooth(p.z-k);
 auto get=[&](int a,int b){
 int loc=(a&127)*128+(b&127)*16384;
 return mix(lut[loc+(i&127)],lut[loc+((i+1)&127)],x);};
 return mix(mix(get(j,k),get(j+1,k),y),mix(get(j,k+1),get(j+1,k+1),y),z);
}
float fbm(Vec p,int n){
 float v=0,a=.5;
 for(int k=0;k<n;k++){v+=a*noise(p);p=Vec{p.x*.8f+p.z*.6f,p.y,p.z*.8f-p.x*.6f}*2.08f;a*=.52f;}
 return v;
}
float density(Vec p,int n){
 float h=-p.y-1.6f;
 if(h<.12||h>2.65)return 0;
 float v=.39f-abs(h-1.42f)*.49f+noise(p*.67f)*.51f;
 if(v<-.42f)return 0;
 return sat((v+fbm(p*3.25f,n)*.65f-.335f)*3.3f);
}
const int W=4096,H=W/2;
unsigned char pixels[H][W][3];
Vec sun={-.623f,.7476f,-.22845f};
void row(int index){
 mt19937 rng(index+17);
 for(int j=index;j<H;j+=8)for(int i=0;i<W;i++){
 float a=(i+.5f-W*.5f)*6.2831853f/W,b=(H*.5f-j-.5f)*3.14159265f/H;
 Vec d={cosf(a)*cosf(b),sinf(b),sinf(a)*cosf(b)};
 float lum=sat(d.x*sun.x+d.y*sun.y+d.z*sun.z);
 float haze=expf(-max(d.y,0.f)*8.6f);
 Vec sky=Vec{.026,.16,.385}*(1-haze)+Vec{.49,.71,.96}*haze+Vec{.92,.58,.28}*(powf(lum,7)*.34f+powf(lum,180)*.66f+powf(lum,23000)*3);
 if(d.y>0){
 float wisps=fbm(Vec{d.x*3,1,d.z*11}*(1/(d.y+.04f)),6);
 sky=sky+Vec{.42,.37,.31}*(sat(wisps-.04f)*min(1.f,d.y*5));}
 Vec c={0,0,0};float trans=1;
 if(d.y<0){
 float end=min(75.f,-4.25f/d.y);
 float t=-1.72f/d.y+.02f*(rng()%1024)/1024.f;
 while(t<end && trans>.003){
 Vec p=d*t+Vec{13.7,0,4.7};float den=density(p,7);
 float step=.014f+.007f*t;
 if(den>0){
 float shadow=0;
 for(float s=.045f;s<2.1;s*=1.98f)shadow+=density(p+sun*s,4)*s;
 float diffuse=expf(-shadow*2.65f);
 float cover=expf(-shadow*.52f);
 float alpha=trans*(1-expf(-den*step*9));
 Vec cloud=Vec{.24,.343,.49}*(.816f+.149f*p.y)+Vec{.305,.3,.28}*cover+Vec{.63,.515,.38}*diffuse;
 float mist=expf(-.026f*t);
 c=c+(cloud*mist+sky*(1-mist))*alpha;trans-=alpha;
 }
 t+=step*(den==0?2:1);
 }
 float land=fbm(d*(-5/d.y),6)*.12f;
 float clear=expf(.29f/d.y);
 sky=Vec{.026f+land,.096f+land,.195f+land}*clear+sky*(1-clear);
 }
 c=c+sky*trans;
 int ch=0;
 for(float f:{c.x,c.y,c.z}) pixels[j][i][ch++]=255*sat(powf(max(.001f,f*.826f),.52f));
 }}
int main(){
 mt19937 rng(14);for(auto& x:lut)x=float(rng()%65536)/32768.f-1.f;
 thread threads[8];for(int i=0;i<8;i++)threads[i]=thread(row,i);
 for(auto& t:threads)t.join();
 printf("P6\n%d %d\n255\n",W,H);fwrite(pixels,1,sizeof pixels,stdout);
}
