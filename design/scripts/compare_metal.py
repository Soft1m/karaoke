from PIL import Image, ImageDraw
D="/home/claude/karaoke/design-lab/design"
ref=Image.open(f"{D}/refs/ref-1-silver-player.png").convert("RGB")
home=Image.open(f"{D}/screenshots/home-F-desktop.png").convert("RGB")
r=ref.crop((300,230,400,300)).resize((500,350),Image.LANCZOS)          # plain chassis right of the VU meters
c=home.crop((560,420,810,495)).resize((500,150),Image.LANCZOS)         # plain chassis beside the button tray
d=home.crop((20,600,270,775)).resize((500,350),Image.LANCZOS)          # desk
out=Image.new("RGB",(1540,385),"#fff"); dr=ImageDraw.Draw(out)
for i,(im,l) in enumerate([(r,"Reference 1 chassis (5x)"),(c,"F chassis (2x)"),(d,"F desk (2x)")]):
    out.paste(im,(10+i*510,25)); dr.text((10+i*510,6),l,fill="#000")
out.save(f"{D}/compare/F-metal-vs-ref.jpg",quality=90)
