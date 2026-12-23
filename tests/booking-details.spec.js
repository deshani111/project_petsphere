import {test,expect} from '@playwright/test';

test('booking details preserves its desktop and mobile layout without removed location content',async({page})=>{
 await page.goto('/design-preview/bookings');
 await expect(page.getByRole('heading',{name:'Booking #PS1042',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Requested care',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Payment details'})).toBeVisible();
 await expect(page.getByText('No payment recorded for this booking.')).toBeVisible();
 await expect(page.getByRole('img',{name:'Cooper',exact:true})).toBeVisible();
 await expect(page.getByRole('img',{name:'Luna',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Message sitter',exact:true})).toHaveAttribute('href','/owner/messages?bookingId=preview');
 await expect(page.getByRole('heading',{name:'Care location'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Open care location map and address'})).toHaveCount(0);
 await page.setViewportSize({width:1440,height:1000});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:'test-results/booking-details-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await expect(page.getByRole('heading',{name:'Booking #PS1042',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/booking-details-mobile.png',fullPage:true});
});
