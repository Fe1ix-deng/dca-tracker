// @vitest-environment jsdom
import {render,screen,waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {it,expect,vi,afterEach} from 'vitest'
import OperationPanel from './OperationPanel'
import {healthyPlan,healthyRecord} from '../test/fixtures'
afterEach(()=>vi.restoreAllMocks())
it('saves the displayed market precision and adds purchases to holdings at the same split valuation day',async()=>{
 vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({quotes:{SPY:{price:12.34567}}})})
 const plan={...healthyPlan,market:'CN',currentPeriod:1,assets:[{...healthyPlan.assets[0],initialSharesOriginal:0,currentShares:10}],splitEvents:[{id:'reverse',ticker:'SPY',effectiveDate:'2026-02-01',newShares:1,oldShares:4}]}
 const record={...healthyRecord,assets:[{ticker:'SPY',price:120,actualShares:10,actualAmount:1200}],totalActualAmount:1200}
 const save=vi.fn(),u=userEvent.setup()
 render(<OperationPanel plan={plan} records={[record]} onSaveRecord={save} onNavigate={()=>{}}/>)
 await waitFor(()=>expect(screen.getByRole('textbox',{name:'SPY 操作价格'})).toHaveValue('12.346'))
 await u.clear(screen.getByRole('textbox',{name:'SPY 实际买入股数'}))
 await u.type(screen.getByRole('textbox',{name:'SPY 实际买入股数'}),'100')
 await u.click(screen.getByRole('button',{name:'确认记录本期操作'}))
 expect(save).toHaveBeenCalledOnce()
 const [saved,nextPlan]=save.mock.calls[0]
 expect(saved.assets[0]).toMatchObject({price:12.346,actualShares:100,actualAmount:1234.6})
 expect(saved.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
 expect(saved.totalActualAmount).toBe(1234.6)
 expect(nextPlan.assets[0].currentShares).toBe(102.5)
 expect(record.assets[0]).toEqual({ticker:'SPY',price:120,actualShares:10,actualAmount:1200})
})
it('manual invalid/empty input remains missing until explicit successful auto retry and record retains real provenance',async()=>{
 const fetch=vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({quotes:{SPY:{price:150}}})}),save=vi.fn(),u=userEvent.setup();render(<OperationPanel plan={healthyPlan} records={[healthyRecord]} onSaveRecord={save} onNavigate={()=>{}}/>);const input=screen.getByRole('textbox',{name:'SPY 操作价格'});await waitFor(()=>expect(input).toHaveValue('150'));await u.clear(input);await u.type(input,'12abc');await u.tab();expect(input).toHaveValue('12abc');expect(screen.getByRole('button',{name:'确认记录本期操作'})).toBeDisabled();expect(screen.getByText(/暂无可用价格/)).toBeVisible();fetch.mockResolvedValueOnce({ok:false,json:async()=>({})});await u.click(screen.getByRole('button',{name:'自动获取价格'}));await waitFor(()=>expect(screen.getByRole('button',{name:'自动获取价格'})).toBeEnabled());expect(input).toHaveValue('12abc');await u.click(screen.getByRole('button',{name:'自动获取价格'}));await waitFor(()=>expect(input).toHaveValue('150'));await u.click(screen.getByRole('button',{name:'确认记录本期操作'}));expect(save.mock.calls[0][0].assets[0].priceSource).toBe('auto')
})
it('suggests whole shares, accepts two-decimal input and preserves historical fractional holdings',async()=>{
 vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({quotes:{SPY:{price:150}}})})
 const save=vi.fn(),u=userEvent.setup()
 render(<OperationPanel plan={{...healthyPlan,currentPeriod:1}} records={[healthyRecord]} onSaveRecord={save} onNavigate={()=>{}}/>)
 const price=screen.getByRole('textbox',{name:'SPY 操作价格'})
 await waitFor(()=>expect(price).toHaveValue('150'))
 const shares=screen.getByRole('textbox',{name:'SPY 实际买入股数'})
 expect(shares).toHaveValue('5')
 await u.clear(shares);await u.type(shares,'3.591')
 expect(screen.getByRole('button',{name:'确认记录本期操作'})).toBeDisabled()
 expect(screen.getByText('股数须为非负数，最多两位小数。')).toBeVisible()
 await u.clear(shares);await u.type(shares,'3.59')
 await u.click(screen.getByRole('button',{name:'确认记录本期操作'}))
 expect(save).toHaveBeenCalledOnce()
 expect(save.mock.calls[0][0].assets[0]).toMatchObject({actualShares:3.59,actualAmount:538.5,suggestedShares:5})
 expect(save.mock.calls[0][1].assets[0].currentShares).toBe(6.09)
})

it('stays on OperationPanel and preserves form values when onSaveRecord fails, then navigates on success',async()=>{
 vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({quotes:{SPY:{price:150}}})})
 const save=vi.fn().mockReturnValueOnce({ok:false,error:'quota'}).mockReturnValueOnce({ok:true})
 const navigate=vi.fn()
 const u=userEvent.setup()
 render(<OperationPanel plan={{...healthyPlan,currentPeriod:1}} records={[healthyRecord]} onSaveRecord={save} onNavigate={navigate}/>)
 const price=screen.getByRole('textbox',{name:'SPY 操作价格'})
 await waitFor(()=>expect(price).toHaveValue('150'))
 const shares=screen.getByRole('textbox',{name:'SPY 实际买入股数'})
 const note=screen.getByRole('textbox',{name:'备注'})
 await u.clear(shares);await u.type(shares,'4.25')
 await u.type(note,'keep this note')
 await u.click(screen.getByRole('button',{name:'确认记录本期操作'}))
 expect(save).toHaveBeenCalledTimes(1)
 expect(navigate).not.toHaveBeenCalled()
 expect(shares).toHaveValue('4.25')
 expect(note).toHaveValue('keep this note')
 await u.click(screen.getByRole('button',{name:'确认记录本期操作'}))
 expect(save).toHaveBeenCalledTimes(2)
 expect(navigate).toHaveBeenCalledTimes(1)
 expect(navigate).toHaveBeenCalledWith('history')
})
