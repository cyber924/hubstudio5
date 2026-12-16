import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalTheme,postMatchesTheme,imageMatchesTheme,imageMatchesSearch,paginate,pickEntertainmentImage,articleLength} from '../src/lib/content.js';
test('legacy travel and food categories stay visible without rewriting existing posts',()=>{
 assert.equal(canonicalTheme('여행·라이프'),'여행·맛집');
 assert.equal(postMatchesTheme({theme:'여행·라이프'},'여행·맛집'),true);
 assert.equal(postMatchesTheme({theme:'맛집'},'여행·맛집'),true);
 assert.equal(postMatchesTheme({theme:'파크골프'},'여행·맛집'),false);
});
test('ImageHub titles identify entertainment photos even when preset tag is product',()=>{
 const movie={id:'film',title:'영화',tags:['제품','도시']},drama={id:'drama',title:'드라마',tags:['제품']},travel={id:'travel',title:'제주 가족여행',tags:['여행']};
 assert.equal(imageMatchesTheme(movie,'엔터'),true);
 assert.equal(imageMatchesTheme(drama,'엔터'),true);
 assert.equal(imageMatchesTheme(travel,'여행·맛집'),true);
 assert.equal(imageMatchesSearch(travel,'제주 여행'),true);
 assert.equal(imageMatchesTheme(travel,'엔터'),false);
 assert.equal(pickEntertainmentImage([travel,drama,movie],'영화')?.id,'film');
 assert.equal(pickEntertainmentImage([travel,drama,movie],'드라마')?.id,'drama');
 assert.equal(pickEntertainmentImage([travel,drama,movie],'예능'),undefined);
});
test('20 images per page, no overlap, filter clamps page',()=>{
 const rows=Array.from({length:47},(_,i)=>i);
 assert.equal(paginate(rows,1).items.length,20);
 assert.equal(paginate(rows,2).items[0],20);
 assert.deepEqual(paginate(rows,3).items,[40,41,42,43,44,45,46]);
 assert.equal(paginate(rows,99).current,3);
 assert.equal(paginate([],3).current,1);
});
test('article length counts visible Korean body only',()=>{
 assert.equal(articleLength({title:'제목',intro:'가나다',sections:[{heading:'소제목',paragraphs:['라마','바사'],caption:'사진 캡션'}],summary:'아자',tags:['태그']}),12);
});
